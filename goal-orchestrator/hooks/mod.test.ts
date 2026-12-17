// Behavior tests for the mod: events in, band and pane out. The test's `on`
// stands in for Claude Code beneath the mod and records what the mod asked
// of it (prompt fills, status lines, copies), so each test can show the mod
// filled the prompt without submitting anything.

import { describe, expect, mock, test } from 'claude-code/testing'
import type { On, RenderElement } from 'claude-code'
import type { Engine } from 'claude-code/testing'

const PLUGIN = 'goal-orchestrator'
const PERSON = { kind: 'composer' } as const
const SCROLL = { offset: 0, bodyRows: 9 }
const BAND = {
  plugin: PLUGIN,
  component: 'AbovePrompt',
  props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 10, bodyColumns: 110, scroll: SCROLL, view: {} },
} as const
const PANE = {
  plugin: PLUGIN,
  component: 'Pane',
  requestId: 'goal-inspector',
  props: { title: 'Goal Inspector', isFocused: true, bodyColumns: 80, placement: 'dock', scroll: SCROLL, view: {} },
} as const

const GOOD = [
  '/goal Fix password-reset token expiration without changing the database schema.',
  '',
  'Done when:',
  '- Expired tokens are rejected and valid tokens still work.',
  '',
  'Constraints:',
  '- Do not add dependencies, commit, push, or deploy.',
  '',
  'Verification:',
  '- Command: {"command": "pytest -q tests/auth", "cwd": ".", "expected_exit": 0, "evidence": "the summary line ending in passed"}',
  '- Command: {"command": "npm run lint", "cwd": ".", "evidence": "stdout"}',
].join('\n')

const BROKEN = [
  `/goal ${'Rebuild the reporting pipeline. '.repeat(130)}`,
  '',
  'Done when:',
  '- Reports match the old output.',
  '',
  'Verification:',
  '- Command: {"command": "./scripts/e2e.sh", "cwd": ""}',
].join('\n')

type World = {
  filled: string[]
  statuses: Array<string | undefined>
  toasts: string[]
  opened: string[]
  copied: string[]
  contexts: string[][]
  commands: string[]
  tools: Array<{ tool: string; input: Record<string, unknown> }>
  files: Record<string, string>
}

/** Claude Code beneath the mod, recording what the mod asked of it. */
function world(on: On): World {
  const w: World = { filled: [], statuses: [], toasts: [], opened: [], copied: [], contexts: [], commands: [], tools: [], files: {} }
  mock.clock(on, { now: Date.UTC(2026, 9, 3, 21, 2) })
  on('command.register', (_$, e) => ({ value: { command: e.name } }))
  on('ui.status', (_$, e) => {
    w.statuses.push(e.text)
    return { value: undefined }
  })
  on('ui.toast', (_$, e) => {
    w.toasts.push(e.text)
    return { value: undefined }
  })
  on('ui.open', (_$, e) => {
    w.opened.push(e.id)
    return { value: { isPlaced: true } }
  })
  on('ui.close', () => ({ value: undefined }))
  on('ui.copy', (_$, e) => {
    w.copied.push(e.text)
    return { value: { isCopied: true } }
  })
  on('fs.read', (_$, e) => ({ value: w.files[e.path] ?? '' }))
  on('prompt.fill', (_$, e) => {
    w.filled.push(e.text)
    return { isFilled: true }
  })
  on('skill.prompt', (_$, e) => ({ text: e.text }))
  on('prompt.submit', (_$, e) => {
    w.contexts.push([...(e.context ?? [])])
    return { text: e.text, context: e.context }
  })
  on('turn.complete', (_$, e) => ({ text: e.answer }))
  on('command.run', (_$, e) => {
    w.commands.push(`/${e.command} ${e.args}`.trim())
    return { text: '' }
  })
  on('session.end', (_$, e) => ({ sessionId: e.sessionId }))
  // Claude Code's own drawing where the mod yields: nothing.
  on('ui.render', ($, e) => h($.ui.resolve(e).Box, {}) as RenderElement)
  on('tool.call', (_$, e) => {
    const { tool, tool_use_id: _id, ...input } = e as unknown as { tool: string; tool_use_id?: string } & Record<string, unknown>
    w.tools.push({ tool, input })
    return { result: {} } as never
  })
  return w
}

const say = ($: Engine, text: string) => $.prompt.submit({ text, origin: PERSON, wait: false })

/** The person's prompt, then the skill expanding for it. */
async function invoke($: Engine, words = 'Use the goal-orchestrator skill to define done for the auth redesign.') {
  await say($, words)
  await $.skill.prompt({ skill: 'goal-orchestrator:goal-orchestrator', text: 'SKILL.md body' })
}

const reply = ($: Engine, answer: string) =>
  $.turn.complete({ answer, durationMs: 1000, isAborted: false, turnId: 'turn-1', reason: 'answer' })

const runCommand = ($: Engine, command: string, args = '') =>
  $.command.run({ command, args, origin: PERSON, presentation: { isFullscreen: true, columns: 120 } })

async function bandText($: Engine): Promise<string | undefined> {
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  const header = await ui.find({ type: 'Text', text: /Goal Orchestrator|⚠/ })
  await ui.unmount()
  return header?.text
}

describe('band', () => {
  test('nothing shows before the skill runs', async ($, on) => {
    const w = world(on)
    await say($, 'Fix the login bug')
    await reply($, GOOD)
    expect(await bandText($)).toBeUndefined()
    expect(w.statuses).toEqual([])
  })

  test('a bare invocation is Guided and Draft, inferred', async ($, on) => {
    const w = world(on)
    await invoke($)
    expect(await bandText($)).toBe('◇ Goal Orchestrator · Guided · Draft (inferred) · no goal yet')
    expect(w.statuses.at(-1)).toBe('goal: Guided · Draft')
  })

  test('stated words set the route and mode', async ($, on) => {
    world(on)
    await invoke($, 'Autonomous: define and run this goal for the auth redesign.')
    expect(await bandText($)).toBe('◇ Goal Orchestrator · Autonomous · Run · no goal yet')
  })

  test('"run the tests" stays in draft; "run it now" switches to run', async ($, on) => {
    world(on)
    await invoke($)
    await say($, 'Run the tests first and tell me what fails.')
    expect(await bandText($)).toContain('· Draft (inferred) ·')
    await say($, 'Those decisions are settled; run it now.')
    expect(await bandText($)).toContain('· Run ·')
  })

  test('a drafted goal shows its size and findings, never "active"', async ($, on) => {
    world(on)
    await invoke($)
    await reply($, `Here is the goal:\n\n\`\`\`text\n${GOOD}\n\`\`\`\n\nShall I start it?`)
    const text = await bandText($)
    expect(text).toMatch(/Guided · Draft \(inferred\) · handover ready · \d{3}\/4,000 · ⚠1$/)
    expect(text).not.toMatch(/active|launched/i)
  })

  test('a broken draft needs fixes and toasts once', async ($, on) => {
    const w = world(on)
    await invoke($)
    await reply($, BROKEN)
    expect(await bandText($)).toMatch(/needs fixes · 4,\d{3}\/4,000 · ✗3 ⚠1$/)
    expect(w.toasts).toEqual(['Goal draft: 3 errors, 1 warning'])
  })

  test('Put /goal in prompt fills the prompt and submits nothing', async ($, on) => {
    const w = world(on)
    await invoke($)
    await reply($, GOOD)
    const contextsBefore = w.contexts.length
    const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
    await ui.press({ key: 'stage' })
    await ui.press({ key: 'copy' })
    await ui.unmount()
    expect(w.filled).toEqual([GOOD])
    expect(w.copied).toEqual([GOOD])
    expect(w.contexts.length).toBe(contextsBefore)
    expect(w.commands).toEqual([])
  })

  test('a run order the mod misses can still be given with Authorize run', async ($, on) => {
    const w = world(on)
    await invoke($)
    await reply($, GOOD)
    const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
    await ui.press({ key: 'run' })
    await ui.unmount()
    expect(w.filled).toEqual(['Those decisions are settled; run it now.'])
  })

  test('Ask Claude to fix names each finding in the prompt box', async ($, on) => {
    const w = world(on)
    await invoke($)
    await reply($, BROKEN)
    const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
    await ui.press({ key: 'fix' })
    await ui.unmount()
    expect(w.filled[0]).toContain('Verification 1: cwd must be a nonempty string')
    expect(w.filled[0]).toContain('missing Constraints:')
    expect(w.filled[0]).toContain('do not start it')
  })

  test('the /goal the person runs moves the lifecycle; /goal clear clears it', async ($, on) => {
    world(on)
    await invoke($)
    await reply($, GOOD)
    await runCommand($, 'goal', GOOD.slice('/goal '.length))
    expect(await bandText($)).toMatch(/^◇ Goal Orchestrator · \/goal submitted \d\d:\d\d · Claude Code shows its state$/)
    await runCommand($, 'goal', 'clear')
    expect(await bandText($)).toMatch(/\/goal cleared \d\d:\d\d/)
  })

  test('Hide removes the band; /goal-orchestrator-status brings it back with the pane', async ($, on) => {
    const w = world(on)
    await invoke($)
    const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
    await ui.press({ key: 'hide' })
    await ui.unmount()
    expect(await bandText($)).toBeUndefined()
    const out = await runCommand($, 'goal-orchestrator-status')
    expect(out.text).toBe('Guided · Draft (inferred) · no goal yet · no draft')
    expect(w.opened).toEqual(['goal-inspector'])
    expect(await bandText($)).toContain('Goal Orchestrator')
  })

  test('the band yields to a survey', async ($, on) => {
    world(on)
    await invoke($)
    const ui = await $.ui.mount({ ...BAND, surface: 'terminal', props: { ...BAND.props, hasSurvey: true } })
    expect(await ui.find({ text: /Goal Orchestrator/ })).toBeUndefined()
    await ui.unmount()
  })

  test('collapsed, the band still returns its row: Claude Code hides it and draws the [-]', async ($, on) => {
    world(on)
    await invoke($)
    const ui = await $.ui.mount({ ...BAND, surface: 'terminal', props: { ...BAND.props, isCollapsed: true } })
    expect(await ui.find({ text: /Goal Orchestrator/ })).toBeDefined()
    await ui.unmount()
  })

  test('/clear resets everything', async ($, on) => {
    const w = world(on)
    await invoke($)
    await reply($, GOOD)
    await $.session.end({ reason: 'clear', sessionId: 'session-1' } as never)
    expect(await bandText($)).toBeUndefined()
    expect(w.statuses.at(-1)).toBeUndefined()
  })
})

describe('draft-mode reminder', () => {
  test('attached once to the first draft prompt after the skill runs, not every prompt', async ($, on) => {
    const w = world(on)
    await invoke($)
    await say($, 'Use Postgres.')
    await say($, 'Keep the API stable.')
    const reminders = w.contexts.map(list => list.filter(text => text.startsWith('goal-orchestrator: draft mode')).length)
    expect(reminders).toEqual([0, 1, 0])
  })

  test('attached again after a return to draft', async ($, on) => {
    const w = world(on)
    await invoke($)
    await say($, 'Use Postgres.')
    await say($, 'Run it now.')
    await say($, 'Hold off, back to draft.')
    const reminders = w.contexts.map(list => list.length)
    expect(reminders).toEqual([0, 1, 0, 1])
  })
})

describe('guard', () => {
  const agent = { tool: 'Agent', description: 'Survey auth', prompt: 'Read the auth module' } as const

  test('warn (default): a subagent in draft runs, and the band warns', async ($, on) => {
    const w = world(on)
    await invoke($)
    await $.tool.call(agent)
    expect(w.tools.map(call => call.tool)).toEqual(['Agent'])
    expect(await bandText($)).toBe(
      '⚠ Draft mode: Claude started a subagent. Skill selection alone does not authorize implementation, goal creation, or delegation.',
    )
  })

  test('deny: a subagent in draft is refused; git status is not', { options: { guard: 'deny' } }, async ($, on) => {
    const w = world(on)
    await invoke($)
    const denied = await $.tool.call(agent)
    expect(JSON.stringify(denied)).toContain('Skill selection alone does not authorize')
    await $.tool.call({ tool: 'Bash', command: 'git status' })
    expect(w.tools.map(call => call.tool)).toEqual(['Bash'])
  })

  // `SetGoal` in 2.1.349, `ProposeGoal` in 2.1.288. The types know only the current name.
  for (const tool of ['SetGoal', 'ProposeGoal'] as Array<'SetGoal'>) {
    const call = { tool, condition: 'all auth tests pass', ask_user: false }

    test(`warn: ${tool} in draft keeps the approval dialog, and the band warns`, async ($, on) => {
      const w = world(on)
      await invoke($)
      await $.tool.call(call)
      expect(w.tools).toEqual([{ tool, input: { condition: 'all auth tests pass', ask_user: true } }])
      expect(await bandText($)).toBe('⚠ Draft mode: Claude proposed a goal. Your approval stays required.')
    })

    test(`deny: ${tool} in draft is refused`, { options: { guard: 'deny' } }, async ($, on) => {
      const w = world(on)
      await invoke($)
      const denied = await $.tool.call(call)
      expect(denied.deny).toContain('Skill selection alone does not authorize')
      expect(w.tools).toEqual([])
      expect(await bandText($)).toBe('⚠ Draft mode: Claude tried to set a goal. Denied.')
    })

    test(`deny: ${tool} in run mode passes unchanged`, { options: { guard: 'deny' } }, async ($, on) => {
      const w = world(on)
      await invoke($, 'Autonomous: define and run this goal.')
      await $.tool.call(call)
      expect(w.tools).toEqual([{ tool, input: { condition: 'all auth tests pass', ask_user: false } }])
    })
  }

  for (const words of ['Please wait for my go-ahead.', 'Stop. Do not proceed.', 'Do not create a goal.']) {
    test(`deny: SetGoal is refused after "Run it now." then "${words}"`, { options: { guard: 'deny' } }, async ($, on) => {
      const w = world(on)
      await invoke($)
      await say($, 'Run it now.')
      await say($, words)
      const denied = await $.tool.call({ tool: 'SetGoal', condition: 'all auth tests pass', ask_user: false })
      expect(denied.deny).toContain('Skill selection alone does not authorize')
      expect(w.tools).toEqual([])
    })
  }

  // Nobody can list every way to set a condition or take an order back, so `deny`
  // keeps the dialog unless the latest words were only a run order.
  for (const [first, later] of [
    ['Run it now.', 'I would rather we left this alone.'],
    ['Run it now, weather allowing.', undefined],
    ['Define and run a goal to fix login, budget willing.', undefined],
  ] as const) {
    test(`deny: SetGoal keeps the approval dialog after "${later ?? first}"`, { options: { guard: 'deny' } }, async ($, on) => {
      const w = world(on)
      await invoke($, 'Autonomous: define and run this goal.')
      await say($, first)
      if (later !== undefined) await say($, later)
      await $.tool.call({ tool: 'SetGoal', condition: 'all auth tests pass', ask_user: false })
      expect(w.tools).toEqual([{ tool: 'SetGoal', input: { condition: 'all auth tests pass', ask_user: true } }])
    })
  }

  test('/goal clear ends the run: the next goal needs a new order', { options: { guard: 'deny' } }, async ($, on) => {
    const w = world(on)
    await invoke($)
    await say($, 'Run it now.')
    await runCommand($, 'goal', 'clear')
    const denied = await $.tool.call({ tool: 'SetGoal', condition: 'all auth tests pass', ask_user: false })
    expect(denied.deny).toContain('Skill selection alone does not authorize')
    expect(w.tools).toEqual([])
  })

  test('/goal clear also ends an order the skill has not read yet', { options: { guard: 'deny' } }, async ($, on) => {
    const w = world(on)
    const expand = () => $.skill.prompt({ skill: 'goal-orchestrator:goal-orchestrator', text: 'SKILL.md body' })
    const propose = () => $.tool.call({ tool: 'SetGoal', condition: 'all auth tests pass', ask_user: false })
    for (const isActive of [false, true]) {
      if (isActive) await expand()
      await say($, 'Run it now.')
      await runCommand($, 'goal', 'clear')
      await expand()
      expect((await propose()).deny).toContain('Skill selection alone does not authorize')
    }
    expect(w.tools).toEqual([])
  })

  test('/clear also ends an order the skill has not read yet', { options: { guard: 'deny' } }, async ($, on) => {
    const w = world(on)
    await say($, 'Run it now.')
    await $.session.end({ reason: 'clear', sessionId: 'session-1' } as never)
    await $.skill.prompt({ skill: 'goal-orchestrator:goal-orchestrator', text: 'SKILL.md body' })
    const denied = await $.tool.call({ tool: 'SetGoal', condition: 'all auth tests pass', ask_user: false })
    expect(denied.deny).toContain('Skill selection alone does not authorize')
    expect(w.tools).toEqual([])
  })

  test('commit and push warn in any mode but run', async ($, on) => {
    const w = world(on)
    await invoke($, 'Autonomous: define and run this goal.')
    await $.tool.call({ tool: 'Bash', command: 'git push -u origin main' })
    expect(w.tools.map(call => call.tool)).toEqual(['Bash'])
    expect(await bandText($)).toBe('⚠ Claude is about to push. That needs your explicit say-so, even in run mode.')
  })

  test('off: no warnings', { options: { guard: 'off' } }, async ($, on) => {
    world(on)
    await invoke($)
    await $.tool.call(agent)
    expect(await bandText($)).toBe('◇ Goal Orchestrator · Guided · Draft (inferred) · no goal yet')
  })

  test('a goal.md written for a headless handover is linted', async ($, on) => {
    const w = world(on)
    w.files['/work/app/goal.md'] = GOOD
    await invoke($)
    await $.tool.call({ tool: 'Write', file_path: '/work/app/goal.md', content: GOOD })
    expect(await bandText($)).toContain('handover ready')
  })
})

describe('a goal cut off before its end', () => {
  const CUT = `${GOOD}\n\n**If blocked:**\n- Report the failing test.`
  const REJECTED = /line 13 .*'\*\*If blocked:\*\*'/

  test('the band needs fixes and offers no shortened goal', async ($, on) => {
    const w = world(on)
    await invoke($)
    await reply($, CUT)
    expect(await bandText($)).toMatch(/needs fixes · \d{3}\/4,000 · ✗1 ⚠1$/)
    const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
    expect(await ui.find({ key: 'stage' })).toBeUndefined()
    expect(await ui.find({ key: 'copy' })).toBeUndefined()
    await ui.press({ key: 'fix' })
    await ui.unmount()
    expect(w.filled).toHaveLength(1)
    expect(w.filled[0]).toMatch(REJECTED)
    expect(w.filled[0]).toContain('do not start it')
  })

  test('the Inspector shows the rejected line and offers no shortened goal', async ($, on) => {
    world(on)
    await invoke($)
    await reply($, CUT)
    const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
    expect(await ui.find({ type: 'Text', text: REJECTED })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /cannot be put in the prompt or copied.*Claude's reply/ })).toBeDefined()
    expect(await ui.find({ key: 'stage' })).toBeUndefined()
    expect(await ui.find({ key: 'copy' })).toBeUndefined()
    expect(await ui.find({ key: 'fix' })).toBeDefined()
    await ui.unmount()
  })

  test('/goal-orchestrator-handover says what to fix and stages nothing', async ($, on) => {
    const w = world(on)
    await invoke($)
    await reply($, CUT)
    const out = await runCommand($, 'goal-orchestrator-handover')
    expect(out.text).toMatch(/^Not staged\./)
    expect(out.text).toMatch(REJECTED)
    expect(w.filled).toEqual([])
    expect(w.copied).toEqual([])
  })

  test('the whole goal, later, is ready again; a later cut is caught', async ($, on) => {
    const w = world(on)
    await invoke($)
    await reply($, CUT)
    await reply($, GOOD)
    expect(await bandText($)).toContain('handover ready')
    await runCommand($, 'goal-orchestrator-handover')
    expect(w.filled).toEqual([GOOD])
    expect(w.copied).toEqual([GOOD])
    await reply($, CUT)
    expect(await bandText($)).toContain('needs fixes')
  })
})

describe('Goal Inspector pane', () => {
  for (const surface of ['terminal', 'desktop'] as const) {
    test(`${surface}: checks are a picker and the selection shows its finding`, async ($, on) => {
      world(on)
      await invoke($)
      await reply($, GOOD)
      const ui = await $.ui.mount({ ...PANE, surface })
      expect(await ui.find({ type: 'Select', key: 'check' })).toBeDefined()
      await ui.select({ key: 'check', value: '2' })
      expect(await ui.find({ type: 'Text', text: 'evidence "stdout" does not say what output proves the check' })).toBeDefined()
      expect(await ui.find({ type: 'Code' })).toBeDefined()
      await ui.unmount()
    })
  }

  test('mobile: no picker, the checks are listed', async ($, on) => {
    world(on)
    await invoke($)
    await reply($, GOOD)
    const ui = await $.ui.mount({ ...PANE, surface: 'mobile' })
    expect(await ui.find({ type: 'Select' })).toBeUndefined()
    expect(await ui.find({ type: 'Text', text: /npm run lint/ })).toBeDefined()
    await ui.unmount()
  })

  test('Authorize run is offered for the latest draft until a run is authorized', async ($, on) => {
    const w = world(on)
    await invoke($)
    await reply($, GOOD)
    const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
    await ui.press({ key: 'run' })
    expect(w.filled).toEqual(['Those decisions are settled; run it now.'])
    await ui.unmount()
    await say($, w.filled[0]!)
    const later = await $.ui.mount({ ...PANE, surface: 'desktop' })
    expect(await later.find({ key: 'run' })).toBeUndefined()
    await later.unmount()
  })

  test('with no draft it offers the route switch', async ($, on) => {
    const w = world(on)
    await invoke($)
    const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
    await ui.press({ key: 'route' })
    await ui.unmount()
    expect(w.filled).toEqual(['Autonomous: choose the remaining implementation details yourself. Stay in draft mode.'])
  })
})
