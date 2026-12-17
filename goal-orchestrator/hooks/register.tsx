// The goal-orchestrator mod: a band above the prompt, the Goal Inspector pane,
// a status line, and two commands. MOD_SPEC.md is the contract this follows.
//
// Two rules hold everywhere below. Buttons that would change what Claude does
// only fill the prompt box; the person presses Enter. Nothing here says a goal
// is active: Claude Code draws its own indicator for that.

import { atom, read, update } from 'claude-code'
import type { EngineInterface, PromptOrigin, Register, ToolCallInput } from 'claude-code'

import type {
  GoalCheck,
  GoalDraft,
  GoalLifecycle,
  GoalNotice,
  GoalNoticeKind,
  GoalStatus,
  GoalView,
} from '../types'
import {
  DRAFT_SENTENCE,
  PHRASES,
  goalCommandKind,
  inferMode,
  inferRoute,
  isGoalFile,
  isOrchestratorSkill,
  isPlainOrder,
  separateAuthority,
} from './infer'
import { GOAL_LIMIT, findGoalBlocks, lintGoal } from './lint'

type $ = EngineInterface

const PLUGIN = 'goal-orchestrator'
const PANE = 'goal-inspector'
const STATUS_COMMAND = 'goal-orchestrator-status'
const HANDOVER_COMMAND = 'goal-orchestrator-handover'
const MAX_DRAFTS = 5
// The mode is read from wording and prefers draft, so the note defers to the person.
const REMINDER = `goal-orchestrator: draft mode, read from the wording. An unambiguous request from the user to run it now overrides this note. ${DRAFT_SENTENCE}`
const DENY = `${PLUGIN}: draft mode. ${DRAFT_SENTENCE} Ask the user to authorize a run.`

const INITIAL_STATUS: GoalStatus = {
  isActive: false,
  route: 'guided',
  routeSource: 'default',
  mode: 'draft',
  modeSource: 'default',
  isPlainOrder: false,
  lifecycle: 'none',
  lifecycleAt: null,
  hasReminded: false,
}
const INITIAL_VIEW: GoalView = { isHidden: false, draftIndex: 0, checkIndex: 1 }

const status = atom({ plugin: 'goal-orchestrator', key: 'status' } as const, INITIAL_STATUS)
const drafts = atom({ plugin: 'goal-orchestrator', key: 'drafts' } as const, [] as GoalDraft[])
const notice = atom({ plugin: 'goal-orchestrator', key: 'notice' } as const, null as GoalNotice | null)
const view = atom({ plugin: 'goal-orchestrator', key: 'view' } as const, INITIAL_VIEW)

/** The person's own words: typed, through Remote Control, or the SDK host's. */
const isPerson = (origin: PromptOrigin) =>
  origin.kind === 'composer' || origin.kind === 'bridge' || origin.kind === 'sdk'

/**
 * Claude Code's goal tool: `SetGoal` in 2.1.349, `ProposeGoal` in 2.1.288, with
 * the same input. Typed as the current name; the types no longer know the old one.
 */
const isGoalTool = (e: ToolCallInput): e is Extract<ToolCallInput, { tool: 'SetGoal' }> =>
  ['SetGoal', 'ProposeGoal'].includes(e.tool)

const capitalize = (word: string) => word.charAt(0).toUpperCase() + word.slice(1)

const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? '' : 's'}`

const routeLabel = (s: GoalStatus) => capitalize(s.route)

const modeLabel = (s: GoalStatus) => `${capitalize(s.mode)}${s.modeSource === 'default' ? ' (inferred)' : ''}`

const clock = (ms: number | null) => {
  if (ms === null) return ''
  const at = new Date(ms)
  return `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`
}

const errorsOf = (draft: GoalDraft) => draft.findings.filter(f => f.severity === 'error').length

const warningsOf = (draft: GoalDraft) => draft.findings.filter(f => f.severity === 'warning').length

const tally = (draft: GoalDraft) =>
  [errorsOf(draft) && `✗${errorsOf(draft)}`, warningsOf(draft) && `⚠${warningsOf(draft)}`].filter(Boolean).join(' ') ||
  '✓'

function lifecycleLabel(s: GoalStatus, latest: GoalDraft | undefined): string {
  switch (s.lifecycle) {
    case 'none':
      return 'no goal yet'
    case 'drafted':
      return latest && errorsOf(latest) > 0 ? 'needs fixes' : 'handover ready'
    case 'submitted':
      return `/goal submitted ${clock(s.lifecycleAt)}`
    case 'cleared':
      return `/goal cleared ${clock(s.lifecycleAt)}`
    case 'proposed':
      return 'goal proposed, waiting for your approval'
    case 'approved':
      return 'goal set through your approval'
    case 'declined':
      return 'goal proposal declined'
  }
}

const severityIcon = (severity: GoalCheck['severity']) =>
  severity === 'error' ? '✗' : severity === 'warning' ? '⚠' : severity === 'note' ? '·' : '✓'

/** Why a draft the parser rejected part of is not staged: it may be shorter than the goal Claude wrote. */
const cutNote = (draft: GoalDraft) =>
  'Part of this goal is outside the goal format, so it cannot be put in the prompt or copied. Fix the rejected line first. ' +
  `Line numbers count from the top of ${draft.source === 'answer' ? "Claude's reply" : draft.source}.`

const fixRequest = (draft: GoalDraft) =>
  [
    'Revise the /goal draft to fix these lint findings. Keep it within 4,000 characters and do not start it.',
    ...draft.findings
      .filter(f => f.severity !== 'note')
      .map(f => `- ${f.check === null ? '' : `Verification ${f.check}: `}${f.message}`),
  ].join('\n')

async function refreshStatusLine($: $) {
  const s = await read($, status)
  if (!s.isActive) {
    $.ui.status(undefined)
    return
  }
  const latest = (await read($, drafts)).at(-1)
  const warning = (await read($, notice)) === null ? '' : ' · ⚠ guard'
  const lint = latest === undefined ? '' : ` · ${tally(latest)}`
  $.ui.status(`goal: ${routeLabel(s)} · ${capitalize(s.mode)}${lint}${warning}`)
}

async function registerCommands($: $) {
  await $.command.register({
    name: STATUS_COMMAND,
    description: 'Open the Goal Inspector and show the goal-orchestrator band',
  })
  await $.command.register({
    name: HANDOVER_COMMAND,
    description: 'Put the latest /goal draft in the prompt and copy it',
  })
}

async function setLifecycle($: $, lifecycle: GoalLifecycle) {
  const at = await $.clock.now()
  await update($, status, s => ({ ...s, lifecycle, lifecycleAt: at }))
}

async function setNotice($: $, kind: GoalNoticeKind, text: string, isDenied: boolean) {
  const at = await $.clock.now()
  await update($, notice, () => ({ kind, text, isDenied, at }))
  await refreshStatusLine($)
}

/** Lint every /goal block in `text` and keep it as the latest draft. */
async function addDrafts($: $, text: string, source: string) {
  const found = findGoalBlocks(text)
  if (found.length === 0) return
  const at = await $.clock.now()
  const existing = await read($, drafts)
  let next = existing
  for (const block of found) {
    const goalText = `/goal ${block.raw}`
    const cut = block.diagnostics[0] ?? null
    // A cut-off goal and its fixed version can have the same text.
    if (next.at(-1)?.text === goalText && next.at(-1)?.cut === cut) continue
    const { sections, checks, findings } = lintGoal(block)
    const id = (next.at(-1)?.id ?? 0) + 1
    next = [...next, { id, at, source, text: goalText, chars: block.chars, sections, checks, findings, cut }].slice(-MAX_DRAFTS)
  }
  const latest = next.at(-1)
  if (next === existing || latest === undefined) return

  await update($, drafts, () => next)
  await update($, view, v => ({ ...v, draftIndex: next.length - 1, checkIndex: latest.checks[0]?.index ?? 1 }))
  await setLifecycle($, 'drafted')
  if (errorsOf(latest) > 0) {
    $.ui.toast(`Goal draft: ${plural(errorsOf(latest), 'error')}, ${plural(warningsOf(latest), 'warning')}`)
  }
  await refreshStatusLine($)
}

async function activate($: $, words: string | undefined) {
  const before = await read($, status)
  const route = words === undefined ? null : inferRoute(words)
  const mode = words === undefined ? null : inferMode(words)
  await update($, status, s => ({
    ...s,
    isActive: true,
    route: route ?? s.route,
    routeSource: route === null ? s.routeSource : 'stated',
    mode: mode ?? s.mode,
    modeSource: mode === null ? s.modeSource : 'stated',
    isPlainOrder: words !== undefined && isPlainOrder(words),
  }))
  if (!before.isActive) await registerCommands($)
  await refreshStatusLine($)
}

async function reset($: $) {
  await update($, status, () => INITIAL_STATUS)
  await update($, drafts, () => [])
  await update($, notice, () => null)
  await update($, view, () => INITIAL_VIEW)
  $.ui.status(undefined)
  await $.ui.close({ id: PANE })
}

const fill = ($: $, text: string) => $.prompt.fill({ text, mode: 'replace' })

async function copy($: $, text: string, surface?: Parameters<$['ui']['copy']>[0]['surface']) {
  const copied = await $.ui.copy({ text, surface })
  $.ui.toast(copied.isCopied ? 'Copied the /goal draft.' : `Could not copy: ${copied.reason}`)
}

const openInspector = ($: $) => $.ui.open({ id: PANE, title: 'Goal Inspector' })

export const register: Register = (on, options) => {
  const guard = String(options.guard ?? 'warn')
  // The person's latest words, for the prompt that invokes the skill. Lost on
  // a reload, which only matters if the skill runs before the next prompt.
  // Forgotten when the person clears the goal or the session: an order they gave
  // before that must not authorize a later run.
  let lastWords: string | undefined

  on('session.start', async ($, e, next) => {
    if ((await read($, status)).isActive) {
      await registerCommands($)
      await refreshStatusLine($)
    }
    return next(e)
  })

  on('session.end', async ($, e, next) => {
    lastWords = undefined
    if (e.reason === 'clear') await reset($)
    return next(e)
  })

  on('skill.prompt', async ($, e, next) => {
    const result = await next(e)
    if (isOrchestratorSkill(e.skill)) await activate($, lastWords)
    return result
  })

  on('prompt.submit', async ($, e, next) => {
    if (!isPerson(e.origin)) return next(e)
    lastWords = e.text
    const s = await read($, status)
    if (!s.isActive) return next(e)

    const route = inferRoute(e.text)
    const mode = inferMode(e.text)
    const nextMode = mode ?? s.mode
    const isSwitch = nextMode !== s.mode
    const needsReminder = nextMode === 'draft' && (isSwitch || !s.hasReminded)
    await update($, status, current => ({
      ...current,
      route: route ?? current.route,
      routeSource: route === null ? current.routeSource : 'stated',
      mode: nextMode,
      modeSource: mode === null ? current.modeSource : 'stated',
      isPlainOrder: isPlainOrder(e.text),
      // In draft after this prompt, the note has gone out now or earlier.
      hasReminded: nextMode === 'draft',
    }))
    if (nextMode === 'run') await update($, notice, () => null)
    await refreshStatusLine($)

    return needsReminder ? next({ ...e, context: [...(e.context ?? []), REMINDER] }) : next(e)
  })

  on('command.run', async ($, e, next) => {
    if (e.command === STATUS_COMMAND) {
      const s = await read($, status)
      if (!s.isActive) return { text: 'goal-orchestrator: the skill has not run in this session.' }
      await update($, view, v => ({ ...v, isHidden: false }))
      await openInspector($)
      const latest = (await read($, drafts)).at(-1)
      const lint = latest === undefined ? 'no draft' : `${latest.chars.toLocaleString('en-US')}/4,000, ${tally(latest)}`
      return { text: `${routeLabel(s)} · ${modeLabel(s)} · ${lifecycleLabel(s, latest)} · ${lint}` }
    }
    if (e.command === HANDOVER_COMMAND) {
      const latest = (await read($, drafts)).at(-1)
      if (latest === undefined) return { text: 'No /goal draft yet.' }
      if (latest.cut) return { text: `Not staged. ${latest.cut}\n${cutNote(latest)}` }
      await fill($, latest.text)
      await copy($, latest.text)
      return { text: 'The /goal draft is in the prompt. Review it and press Enter to submit it yourself.' }
    }

    if (isOrchestratorSkill(e.command) && isPerson(e.origin)) lastWords = e.args
    if (e.command !== 'goal' || !isPerson(e.origin)) return next(e)
    if (goalCommandKind(e.args) === 'clear') lastWords = undefined

    const result = await next(e)
    if ((await read($, status)).isActive) {
      const kind = goalCommandKind(e.args)
      if (kind === 'set') await setLifecycle($, 'submitted')
      if (kind === 'clear') {
        await setLifecycle($, 'cleared')
        // The run the person ordered is over; the next goal needs a new order.
        await update($, status, (s): GoalStatus => ({
          ...s,
          mode: 'draft',
          modeSource: 'stated',
          isPlainOrder: false,
          hasReminded: false,
        }))
      }
      await update($, notice, () => null)
      await refreshStatusLine($)
    }
    return result
  })

  on('turn.complete', async ($, e, next) => {
    const result = await next(e)
    if (e.agentId === undefined && e.answer && (await read($, status)).isActive) {
      await addDrafts($, e.answer, 'answer')
    }
    return result
  })

  on('tool.call', async ($, e, next) => {
    const s = await read($, status)
    if (!s.isActive) return next(e)
    const isGuarded = s.mode === 'draft' && guard !== 'off'

    if (isGoalTool(e)) {
      if (isGuarded && guard === 'deny') {
        await setNotice($, 'goal-creation', 'Draft mode: Claude tried to set a goal. Denied.', true)
        return { deny: DENY }
      }
      if (isGuarded) {
        await setNotice($, 'goal-creation', 'Draft mode: Claude proposed a goal. Your approval stays required.', false)
      }
      await setLifecycle($, 'proposed')
      // Words can be misread, so `deny` skips the approval dialog only right after a plain run order.
      const needsApproval = isGuarded || (guard === 'deny' && !s.isPlainOrder)
      const result = await next(needsApproval ? { ...e, ask_user: true } : e)
      await setLifecycle($, result.deny !== undefined || result.isError === true ? 'declined' : 'approved')
      await refreshStatusLine($)
      return result
    }

    if (e.tool === 'Agent' && isGuarded) {
      const isDenied = guard === 'deny'
      await setNotice($, 'delegation', `Draft mode: Claude ${isDenied ? 'tried to start' : 'started'} a subagent. ${DRAFT_SENTENCE}`, isDenied)
      return isDenied ? { deny: DENY } : next(e)
    }

    if (e.tool === 'Write' || e.tool === 'Edit' || e.tool === 'NotebookEdit') {
      const path = e.tool === 'NotebookEdit' ? e.notebook_path : e.file_path
      if (e.tool !== 'NotebookEdit' && isGoalFile(path)) {
        const result = await next(e)
        if (result.deny === undefined && result.isError !== true) {
          const text = await $.fs.read(path).catch(() => (e.tool === 'Write' ? e.content : ''))
          if (typeof text === 'string') await addDrafts($, text, path)
        }
        return result
      }
      if (isGuarded) {
        const name = path.split(/[\\/]/).pop() ?? path
        await setNotice($, 'implementation', `Draft mode: Claude is editing ${name}. ${DRAFT_SENTENCE}`, false)
      }
      return next(e)
    }

    if (e.tool === 'Bash' && guard !== 'off') {
      const action = separateAuthority(e.command)
      if (action !== null) {
        await setNotice($, 'separate-authority', `Claude is about to ${action}. That needs your explicit say-so, even in run mode.`, false)
      }
    }
    return next(e)
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)
    const s = await read($, status)
    const v = await read($, view)
    if (!s.isActive || v.isHidden) return next(e)

    const list = await read($, drafts)
    const warning = await read($, notice)
    const latest = list.at(-1)
    const { Box, Button, Text } = $.ui.resolve(e)
    const hide = <Button key="hide" label="Hide" hotkey="x" onPress={() => update($, view, w => ({ ...w, isHidden: true }))} />
    const inspector = <Button key="inspect" label="Inspector" hotkey="1" onPress={() => openInspector($)} />

    if (warning !== null) {
      const isDraftWarning = warning.kind !== 'separate-authority'
      return (
        <Box flexDirection="column">
          <Text color={warning.isDenied ? 'red' : 'yellow'} wrap="truncate-end">
            ⚠ {warning.text}
          </Text>
          <Box flexDirection="row" gap={2}>
            {isDraftWarning
              ? [
                  <Button key="run" label="Authorize run" hotkey="1" onPress={() => fill($, PHRASES.run)} />,
                  <Button key="keep" label="Keep drafting" hotkey="2" onPress={() => fill($, PHRASES.draft)} />,
                ]
              : inspector}
            <Button key="dismiss" label="Dismiss" hotkey="x" onPress={() => update($, notice, () => null)} />
          </Box>
        </Box>
      )
    }

    const parts = ['◇ Goal Orchestrator']
    if (s.lifecycle !== 'submitted') parts.push(routeLabel(s), modeLabel(s))
    parts.push(lifecycleLabel(s, latest))
    if (s.lifecycle === 'submitted') parts.push('Claude Code shows its state')
    else if (latest !== undefined) parts.push(`${latest.chars.toLocaleString('en-US')}/4,000`, tally(latest))
    const otherRoute = s.route === 'guided' ? 'autonomous' : 'guided'

    const authorize = (hotkey: string) => (
      <Button key="run" label="Authorize run" hotkey={hotkey} onPress={() => fill($, PHRASES.run)} />
    )
    // A fragment draws as a column, so the row's buttons are a plain list.
    const actions = [inspector]
    if (s.lifecycle === 'submitted') {
      actions.push(
        <Button key="status" label="Goal status" hotkey="2" onPress={() => $.command.run({ command: 'goal' })} />,
        <Button key="clear" label="Put /goal clear in prompt" hotkey="3" onPress={() => fill($, '/goal clear')} />,
      )
    } else if (latest !== undefined) {
      if (!latest.cut) {
        actions.push(
          <Button key="stage" label="Put /goal in prompt" hotkey="2" variant="primary" onPress={() => fill($, latest.text)} />,
          <Button key="copy" label="Copy" hotkey="3" onPress={press => copy($, latest.text, press.surface)} />,
        )
      }
      if (errorsOf(latest) + warningsOf(latest) > 0) {
        actions.push(
          <Button key="fix" label="Ask Claude to fix" hotkey={latest.cut ? '2' : '4'} onPress={() => fill($, fixRequest(latest))} />,
        )
      }
      if (s.mode === 'draft' && !latest.cut) actions.push(authorize('5'))
    } else {
      actions.push(
        <Button key="route" label={`Switch to ${capitalize(otherRoute)}`} hotkey="2" onPress={() => fill($, PHRASES[otherRoute])} />,
      )
      if (s.mode === 'draft') actions.push(authorize('3'))
    }
    actions.push(hide)

    return (
      <Box flexDirection="column">
        <Text wrap="truncate-end">
          <Text color="cyan">{parts[0]}</Text>
          {` · ${parts.slice(1).join(' · ')}`}
        </Text>
        <Box flexDirection="row" gap={2}>
          {actions}
        </Box>
      </Box>
    )
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const s = await read($, status)
    const v = await read($, view)
    const list = await read($, drafts)
    const { Box, Button, Code, Text } = $.ui.resolve(e)
    // Mobile draws no Select yet: list the checks there instead.
    const Select = e.surface === 'mobile' ? undefined : $.ui.resolve(e).Select
    const close = <Button key="close" label="Close" role="dismiss" onPress={() => $.ui.close({ id: PANE })} />
    const draft = list[Math.min(v.draftIndex, list.length - 1)]
    const header = `${routeLabel(s)} · ${modeLabel(s)} · ${lifecycleLabel(s, list.at(-1))}`

    if (draft === undefined) {
      const otherRoute = s.route === 'guided' ? 'autonomous' : 'guided'
      return (
        <Box flexDirection="column" gap={1}>
          <Text bold>{header}</Text>
          <Text dimColor>No /goal draft yet. When Claude drafts one, it shows here with its checks.</Text>
          <Box flexDirection="row" gap={2}>
            <Button key="route" label={`Switch to ${capitalize(otherRoute)}`} hotkey="1" onPress={() => fill($, PHRASES[otherRoute])} />
            {s.mode === 'draft' && <Button key="run" label="Authorize run" hotkey="2" onPress={() => fill($, PHRASES.run)} />}
            {close}
          </Box>
        </Box>
      )
    }

    const width = e.props.bodyColumns ?? e.viewport?.columns ?? 80
    const barWidth = Math.max(10, Math.min(40, width - 30))
    const filled = Math.min(barWidth, Math.round((draft.chars / GOAL_LIMIT) * barWidth))
    const isOver = draft.chars > GOAL_LIMIT
    const mark = (isPresent: boolean, isOptional = false) => (isPresent ? '✓' : isOptional ? '·' : '✗')
    const selected = draft.checks.find(check => check.index === v.checkIndex) ?? draft.checks[0]
    const checkFindings = draft.findings.filter(f => f.check !== null && f.check === selected?.index)
    const blockFindings = draft.findings.filter(f => f.check === null)
    const kindLabel = (check: GoalCheck) => capitalize(check.kind).padEnd(8)

    return (
      <Box flexDirection="column">
        <Text bold>{header}</Text>
        {list.length > 1 && Select !== undefined && (
          <Select
            key="draft"
            label="Draft"
            value={String(v.draftIndex)}
            options={list.map((one, at) => ({
              value: String(at),
              label: `#${one.id} · ${clock(one.at)} · ${one.source === 'answer' ? 'reply' : one.source.split(/[\\/]/).pop()} · ${tally(one)}`,
            }))}
            onSelect={value =>
              update($, view, w => ({ ...w, draftIndex: Number(value), checkIndex: list[Number(value)]?.checks[0]?.index ?? 1 }))
            }
          />
        )}
        <Text>
          {'Size      '}
          <Text color={isOver ? 'red' : 'green'}>{'█'.repeat(filled)}</Text>
          <Text dimColor>{'░'.repeat(barWidth - filled)}</Text>
          {`  ${draft.chars.toLocaleString('en-US')} / 4,000`}
        </Text>
        <Text>
          {`Sections  ${mark(draft.sections.doneWhen)} Done when  ${mark(draft.sections.constraints)} Constraints  ` +
            `${mark(draft.sections.verification)} Verification  ${mark(draft.sections.ifBlocked, true)} If blocked`}
        </Text>
        {blockFindings.map((finding, at) => (
          <Text key={`block-${at}`} color={finding.severity === 'error' ? 'red' : finding.severity === 'warning' ? 'yellow' : undefined} dimColor={finding.severity === 'note'} wrap="wrap">
            {severityIcon(finding.severity)} {finding.message}
          </Text>
        ))}
        {draft.checks.length > 0 && Select !== undefined && (
          <Select
            key="check"
            label="Checks"
            value={String(selected?.index ?? 1)}
            options={draft.checks.map(check => ({
              value: String(check.index),
              label: `${severityIcon(check.severity)} ${kindLabel(check)} ${check.label}`,
            }))}
            onSelect={value => update($, view, w => ({ ...w, checkIndex: Number(value) }))}
          />
        )}
        {draft.checks.length > 0 &&
          Select === undefined &&
          draft.checks.map(check => (
            <Text key={`check-${check.index}`} wrap="truncate-end">
              {severityIcon(check.severity)} {kindLabel(check)} {check.label}
            </Text>
          ))}
        {checkFindings.map((finding, at) => (
          <Text key={`finding-${at}`} color={finding.severity === 'error' ? 'red' : 'yellow'} wrap="wrap">
            {severityIcon(finding.severity)} {finding.message}
          </Text>
        ))}
        {draft.cut && (
          <Text color="red" wrap="wrap">
            {cutNote(draft)}
          </Text>
        )}
        <Code source={draft.text} wrap="wrap" />
        <Box flexDirection="row" gap={2}>
          {!draft.cut && [
            <Button key="stage" label="Put /goal in prompt" hotkey="1" variant="primary" onPress={() => fill($, draft.text)} />,
            <Button key="copy" label="Copy" hotkey="2" onPress={press => copy($, draft.text, press.surface)} />,
          ]}
          {errorsOf(draft) + warningsOf(draft) > 0 && (
            <Button key="fix" label="Ask Claude to fix" hotkey={draft.cut ? '1' : '3'} onPress={() => fill($, fixRequest(draft))} />
          )}
          {s.mode === 'draft' && draft === list.at(-1) && !draft.cut && (
            <Button key="run" label="Authorize run" hotkey="4" onPress={() => fill($, PHRASES.run)} />
          )}
          {close}
        </Box>
      </Box>
    )
  })
}
