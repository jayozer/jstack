// Goal block finder and lint. Pure: no `$`, so tests and the hooks share it.
//
// findGoalBlocks ports find_goal_block_records from scripts/goal_parsing.py
// for the Claude runtime. Its `chars` must equal Python's raw_character_count,
// which benchmark_goals.py holds to 4,000; hooks/lint.test.ts checks that
// against fixtures the Python extractor writes. The rules come from
// references/verification.md and scripts/verification_checks.py.

import type { GoalCheck, GoalFinding, GoalSections, GoalSeverity } from '../types'

export const GOAL_LIMIT = 4000

const CLAUDE_SUBCOMMANDS = new Set(['clear', 'stop', 'off', 'reset', 'none', 'cancel'])
const SECTION_HEADINGS = new Set([
  'done when:',
  'constraints:',
  'verification:',
  'if blocked:',
  'decisions needed:',
])
const LEGACY_PREFIXES = ['done only when', 'constraints:', 'verification:', 'stop after']
const BLOCK_ENDS = ['```', '~~~', '#', '<!--']
const BULLET_RE = /^(?:[-*+] |[0-9]+\. )/
/** An HTML comment opener, or the inline code that may show one. */
const OPENER_RE = /(?<!`)(`+)(?!`).+?(?<!`)\1(?!`)|<!--/gs
/** Control characters and the byte order mark; see HIDDEN_RE in scripts/goal_parsing.py. */
const HIDDEN_RE = /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f\ufeff]/
const COMMAND_FIELDS = new Set(['command', 'cwd', 'expected_exit', 'evidence'])
const BARE_EVIDENCE = new Set(['stdout', 'output', 'passes', 'full output', 'clean output'])
// The authoring placeholders benchmark_goals.py reserves: [TEST COMMAND], <command>.
const PLACEHOLDER_RE = /\[[A-Z][A-Z0-9 /_-]*\]|<[A-Za-z_][A-Za-z0-9 /_-]*>/g

export type GoalBlock = {
  /** Section lines joined, as Python's `block`. */
  block: string
  /** The body after `/goal `, blank lines and spacing kept. */
  raw: string
  chars: number
  startLine: number
  endLine: number
  /** What the parser had to leave out or could not place, with its line; empty for a clean goal. */
  diagnostics: string[]
}

export type GoalLint = {
  sections: GoalSections
  checks: GoalCheck[]
  findings: GoalFinding[]
  errors: number
  warnings: number
}

const isBullet = (line: string) => BULLET_RE.test(line)

const stripBullet = (line: string) => line.replace(BULLET_RE, '')

/** A bullet that lintCheck reads as a Command record. */
const isCommand = (line: string) => isBullet(line) && stripBullet(line).trim().toLowerCase().startsWith('command:')

/** A Command record: one flat JSON object. `<!--` inside its strings is data. */
const RECORD_RE = /^command:\s*(\{(?:[^"{}\[\]<]|"(?:[^"\\]|\\.)*")*\})$/is

/** A Command bullet that holds one valid flat JSON object and nothing else. */
function isRecord(line: string): boolean {
  if (line.includes('\ufffd')) return false // stands for a hidden character, which JSON may not allow
  const match = isBullet(line) ? RECORD_RE.exec(stripBullet(line).trim()) : null
  if (match === null) return false
  try {
    JSON.parse(match[1]!)
    return true
  } catch {
    return false
  }
}

const isHeading = (line: string) => SECTION_HEADINGS.has(line.toLowerCase())

/** `/goal` or `/goal ...`, not a path such as `/goals/x`. */
const startsGoal = (line: string) => line === '/goal' || line.startsWith('/goal ')

const endsBlock = (line: string) => startsGoal(line) || BLOCK_ENDS.some(prefix => line.startsWith(prefix))

/** `If blocked: stop.` on one line, with or without markdown around the name. */
function isInlineSection(line: string): boolean {
  const plain = line.toLowerCase().replace(/^#+\s*|[*_`]+/g, '').replace(/\s+/g, ' ').replace(/ :/g, ':')
  return [...SECTION_HEADINGS].some(heading => plain.startsWith(heading))
}

const hasLegacyPrefix = (lower: string) => LEGACY_PREFIXES.some(prefix => lower.startsWith(prefix))

/** A section name dressed as markdown ('### Done when:', '**Done when:**'). */
function isSectionLike(line: string): boolean {
  const lower = line.toLowerCase()
  if (SECTION_HEADINGS.has(lower)) return false
  const core = lower
    .replace(/^#+\s*/, '')
    .replace(/[*_`]+/g, '')
    .trim()
    .replace(/:+$/, '')
  return SECTION_HEADINGS.has(`${core}:`)
}

function isPlainProse(line: string): boolean {
  if (!line) return false
  const lower = line.toLowerCase()
  return !(
    endsBlock(line) ||
    isBullet(line) ||
    SECTION_HEADINGS.has(lower) ||
    hasLegacyPrefix(lower) ||
    isSectionLike(line)
  )
}

function nextNonEmpty(lines: string[], start: number): number | null {
  for (let index = start; index < lines.length; index += 1) {
    if (lines[index]!.trim()) return index
  }
  return null
}

/** Lines with their endings kept, as Python's splitlines(keepends=True). */
function splitKeepEnds(text: string): string[] {
  const out: string[] = []
  const re = /[^\r\n]*(?:\r\n|\r|\n)|[^\r\n]+$/g
  for (const match of text.matchAll(re)) out.push(match[0])
  return out
}

/** The code fence still open after `line`, or null outside one. */
function fenceAfter(fence: string | null, line: string): string | null {
  const match = /^(`{3,}(?!.*`)|~{3,})(.*)$/s.exec(line)
  if (match === null) return fence
  if (fence === null) return match[1]!
  return match[1]!.startsWith(fence) && !match[2]!.trim() ? null : fence
}

/** Whether an HTML comment is still open after `line`. */
function commentAfter(isOpen: boolean, line: string): boolean {
  for (;;) {
    if (isOpen) {
      const close = line.indexOf('-->')
      if (close === -1) return true
      line = line.slice(close + 3)
    } else {
      const opener = [...line.matchAll(OPENER_RE)].find(match => match[0] === '<!--')
      if (opener === undefined) return false
      line = line.slice(opener.index + 2) // `<!-->` is a whole comment
    }
    isOpen = !isOpen
  }
}

/**
 * For each line, where a comment open at its start began, reading code fences as
 * ordinary text. See _open_comments in scripts/goal_parsing.py.
 */
function openComments(lines: string[]): Array<number | null> {
  const lastClose = lines.findLastIndex(line => line.includes('-->'))
  const starts: Array<number | null> = []
  let opened: number | null = null
  lines.forEach((line, at) => {
    starts.push(opened)
    if (opened === null && isRecord(line.trim())) return
    const isOpen = commentAfter(opened !== null, line)
    if (!isOpen || at >= lastClose) opened = null
    else if (opened === null || line.includes('-->')) opened = at
  })
  return [...starts, opened]
}

/** How far a section's bullets may sit from its heading; four spaces is a code block. */
const BULLET_INDENTS = ['', ' ', '  ', '   ']

/**
 * Index of the first Command bullet in a goal that is not plainly a check, or -1.
 * Stricter than the block finder on purpose; see _misplaced_command in
 * scripts/goal_parsing.py.
 */
function misplacedCommand(lines: string[]): number {
  const margin = lines[0]!.slice(0, lines[0]!.length - lines[0]!.trimStart().length)
  const sections: string[] = []
  let isPlain = true
  let bulletMargin: string | null = null
  return lines.findIndex(raw => {
    const line = raw.trim()
    const indent = raw.slice(0, raw.length - raw.trimStart().length)
    if (isHeading(line) && indent === margin) {
      sections.push(line.toLowerCase())
      bulletMargin = null
    } else if (line && sections.length > 0) {
      if (bulletMargin === null && isBullet(line) && BULLET_INDENTS.some(extra => indent === margin + extra)) {
        bulletMargin = indent
      }
      const isWrapped =
        bulletMargin !== null && (raw.startsWith(`${bulletMargin}  `) || raw.startsWith(`${bulletMargin}\t`))
      if (indent === bulletMargin ? !isBullet(line) : isHeading(line) || !isWrapped) isPlain = false
    }
    // In the goal's first Verification section, with none after it yet.
    const isCheck =
      isPlain && indent === bulletMargin && sections.length > 0 && sections.indexOf('verification:') === sections.length - 1
    return isCommand(line) && !isCheck
  })
}

/** Code points, as Python's len(). */
const countChars = (text: string) => [...text].length

export function findGoalBlocks(text: string): GoalBlock[] {
  const original = splitKeepEnds(text.replace(/^\ufeff/, ''))
  const lines = original.map(line => line.replace(/[\r\n]+$/, '').replace(new RegExp(HIDDEN_RE, 'g'), '\ufffd'))
  const records: GoalBlock[] = []
  let fence: string | null = null
  let i = 0
  let isInComment = false
  const commentAt = openComments(lines)

  while (i < lines.length) {
    const stripped = lines[i]!.trim()
    // A goal that is commented out is not offered.
    if (isInComment) {
      isInComment = commentAfter(true, stripped)
      i += 1
      continue
    }
    const rest = stripped.startsWith('/goal ') ? stripped.slice('/goal '.length).trim() : ''
    const firstWord = rest ? rest.split(/\s+/)[0]! : ''
    if (!rest || CLAUDE_SUBCOMMANDS.has(firstWord)) {
      const wasFenced = fence !== null
      fence = fenceAfter(fence, stripped)
      isInComment = !wasFenced && fence === null && commentAfter(false, stripped)
      i += 1
      continue
    }

    const block = [rest]
    const diagnostics: string[] = []
    let section: string | null = null
    const start = i
    let end = i
    i += 1
    const ended = (reason: string) => `Goal block ended at line ${end + 1}: ${reason}`

    while (i < lines.length) {
      const line = lines[i]!.trim()
      const lower = line.toLowerCase()

      if (isSectionLike(line)) {
        diagnostics.push(
          ended(`section heading at line ${i + 1} is not in the plain 'Done when:' form: '${line}'`),
        )
        break
      }
      if (endsBlock(line)) break

      if (!line) {
        const next = nextNonEmpty(lines, i + 1)
        const following = next === null ? '' : lines[next]!.trim()
        if (isHeading(following) || (section !== null && isBullet(following))) {
          i += 1
          continue
        }
        if (isSectionLike(following)) {
          diagnostics.push(
            ended(
              `section heading at line ${(next ?? 0) + 1} is not in the plain 'Done when:' form: '${following}'`,
            ),
          )
        } else if (isBullet(following)) {
          diagnostics.push(ended(`bullet at line ${(next ?? 0) + 1} is outside any section: '${following}'`))
        } else if (section !== null && next !== null && /^\s/.test(lines[next]!)) {
          diagnostics.push(
            ended(
              `indented continuation at line ${next + 1} after a blank line is unsupported; ` +
                `keep the item together or use another bullet: '${following}'`,
            ),
          )
        }
        break
      }

      if (SECTION_HEADINGS.has(lower)) {
        section = lower.slice(0, -1)
        block.push(line)
        end = i
        i += 1
        continue
      }
      if (section !== null && isBullet(line)) {
        block.push(line)
        end = i
        i += 1
        continue
      }
      if (hasLegacyPrefix(lower)) {
        block.push(line)
        end = i
        i += 1
        continue
      }
      // A wrapped line inside a structured section joins the bullet above it.
      const last = block[block.length - 1]!
      if (section !== null && isBullet(last)) {
        if (section === 'verification' && isCommand(last)) {
          diagnostics.push(`Command record must occupy one line; continuation at line ${i + 1}: '${line}'`)
          break
        }
        block[block.length - 1] = `${last} ${line}`
        end = i
        i += 1
        continue
      }
      // A wrapped objective counts only when a section heading follows it.
      if (section === null && block.length === 1 && isPlainProse(line)) {
        let j = i
        while (j < lines.length && isPlainProse(lines[j]!.trim())) j += 1
        const heading = nextNonEmpty(lines, j)
        if (heading !== null && isHeading(lines[heading]!.trim())) {
          block[0] = [block[0], ...lines.slice(i, j).map(one => one.trim())].join(' ')
          end = j - 1
          i = heading
          continue
        }
        diagnostics.push(`Possible wrapped objective at line ${i + 1}: '${line}'`)
        break
      }

      if (section !== null) {
        diagnostics.push(`Goal block ended at line ${i + 1}: unrecognized line '${line}'`)
      } else if (isBullet(line)) {
        diagnostics.push(ended(`bullet at line ${i + 1} is outside any section: '${line}'`))
      }
      break
    }

    // Text left inside the goal's own fence was part of the goal. After an
    // unfenced goal, prose is ordinary conversation; but once a section is open,
    // a code block or 'If blocked: ...' line right after it, or a later section
    // heading, was not. The tail ends at the next goal and at the goal's closing
    // fence or, for an unfenced goal, the next markdown heading.
    let rejected: number | null = null
    let isLost = false
    let openFence = fence
    for (let cursor = end + 1; cursor < lines.length; cursor += 1) {
      const following = lines[cursor]!.trim()
      const wasOpen = openFence !== null
      openFence = fenceAfter(openFence, following)
      const isSection = isHeading(following) || isSectionLike(following)
      if (startsGoal(following) || (fence !== null && openFence === null)) break
      const isLostSection = isSection || (rejected === null && isInlineSection(following))
      if (!wasOpen && following.startsWith('#') && !isLostSection) break
      if (following && rejected === null) {
        rejected = cursor
        isLost =
          fence !== null ||
          (section !== null &&
            (openFence !== null || isInlineSection(following) || HIDDEN_RE.test(original[cursor]!))) ||
          (following.startsWith('<!--') && cursor === end + 1)
      }
      isLost ||= section !== null && !wasOpen && isSection
    }
    if (diagnostics.length === 0 && isLost && rejected !== null) {
      diagnostics.push(
        ended(
          `text at line ${rejected + 1} is outside the goal format; ` +
            `put it in a bullet under a section heading: '${lines[rejected]!.trim()}'`,
        ),
      )
    }
    const body = lines.slice(start, end + 1)
    const hidden = original.slice(start, end + 1).findIndex(line => HIDDEN_RE.test(line))
    // The line whose comment hides part of the goal. In a code fence `<!--` is text,
    // unless a later line closes it: the fence itself may have been misread.
    let opened = commentAt.slice(start, end + 2).find(at => at !== null) ?? null
    for (const [at, line] of fence === null ? body.entries() : []) {
      // `<!--` inside a Command record is data.
      if (isInComment || !isRecord(line.trim())) isInComment = commentAfter(isInComment, line)
      if (isInComment) opened ??= start + at
    }
    const misplaced = misplacedCommand(body)
    if (diagnostics.length > 0) {
      // The goal already has an error, so nothing more is needed to stop its checks.
    } else if (hidden !== -1) {
      diagnostics.push(
        `Hidden control character at line ${start + hidden + 1}, so no check runs; delete it: '${body[hidden]!.trim()}'`,
      )
    } else if (opened !== null) {
      diagnostics.push(
        `HTML comment opened at line ${opened + 1} may hide part of this goal, so no check runs; ` +
          `close it on its own line or remove it: '${lines[opened]!.trim()}'`,
      )
    } else if (misplaced !== -1) {
      diagnostics.push(
        `Command record at line ${start + misplaced + 1} is not plainly a bullet of the goal's 'Verification:' section, ` +
          `so no check runs; move examples out and indent wrapped lines: '${lines[start + misplaced]!.trim()}'`,
      )
    }

    const firstRaw = original[start]!.replace(/^\s+/, '').slice('/goal '.length)
    const raw = [firstRaw, ...original.slice(start + 1, end + 1)].join('').replace(/[\r\n]+$/, '')
    records.push({
      block: block.join('\n'),
      raw,
      chars: countChars(raw),
      startLine: start + 1,
      endLine: end + 1,
      diagnostics,
    })
  }

  return records
}

/** The bullets under one heading of a normalized block, markers removed. */
function sectionItems(block: string, heading: string): string[] {
  const items: string[] = []
  let isCollecting = false
  for (const line of block.split('\n').slice(1)) {
    const stripped = line.trim()
    const lower = stripped.toLowerCase()
    if (SECTION_HEADINGS.has(lower)) {
      isCollecting = lower === `${heading}:`
      continue
    }
    if (isCollecting && isBullet(stripped)) items.push(stripBullet(stripped).trim())
  }
  return items
}

/** Top-level keys of a JSON object text, duplicates kept, in order. */
function topLevelKeys(json: string): string[] {
  const keys: string[] = []
  let depth = 0
  let index = 0
  let isExpectingKey = false
  while (index < json.length) {
    const char = json[index]!
    if (char === '"') {
      let close = index + 1
      while (close < json.length && json[close] !== '"') close += json[close] === '\\' ? 2 : 1
      if (depth === 1 && isExpectingKey) keys.push(JSON.parse(json.slice(index, close + 1)))
      isExpectingKey = false
      index = close + 1
      continue
    }
    if (char === '{' || char === '[') depth += 1
    if (char === '}' || char === ']') depth -= 1
    if ((char === '{' && depth === 1) || (char === ',' && depth === 1)) isExpectingKey = true
    index += 1
  }
  return keys
}

const clip = (text: string, size: number) => (text.length > size ? `${text.slice(0, size - 1)}…` : text)

type CheckLint = { kind: GoalCheck['kind']; label: string; findings: Array<[GoalSeverity, string]> }

function lintCheck(item: string): CheckLint {
  const colon = item.indexOf(':')
  const kind = colon === -1 ? 'prose' : item.slice(0, colon).toLowerCase()
  const body = colon === -1 ? '' : item.slice(colon + 1).trim()

  if (kind !== 'command') {
    const criterion = kind === 'manual' || kind === 'file' ? body : item
    const shown: GoalCheck['kind'] = kind === 'manual' || kind === 'file' ? kind : 'prose'
    return {
      kind: shown,
      label: clip(criterion || item, 60),
      findings: criterion.trim() ? [] : [['error', `empty ${kind} check`]],
    }
  }

  const findings: Array<[GoalSeverity, string]> = []
  if (body.startsWith('`')) {
    return { kind: 'command', label: clip(body, 60), findings: [['error', 'Command record is wrapped in backticks; write the JSON bare']] }
  }
  let record: unknown
  try {
    // Untrimmed: JSON allows only plain spaces and tabs around a record, as Python does.
    record = JSON.parse(item.slice(colon + 1))
  } catch {
    return { kind: 'command', label: clip(body, 60), findings: [['error', 'Command record is not single-line JSON']] }
  }
  if (record === null || typeof record !== 'object' || Array.isArray(record)) {
    return { kind: 'command', label: clip(body, 60), findings: [['error', 'Command record must be a JSON object']] }
  }

  const fields = record as Record<string, unknown>
  const keys = topLevelKeys(body)
  const duplicates = [...new Set(keys.filter((key, at) => keys.indexOf(key) !== at))]
  if (duplicates.length > 0) findings.push(['error', `duplicate field ${duplicates.join(', ')}`])
  const unknown = Object.keys(fields).filter(key => !COMMAND_FIELDS.has(key)).sort()
  if (unknown.length > 0) findings.push(['error', `unknown field ${unknown.join(', ')}`])

  for (const field of ['command', 'cwd']) {
    const value = fields[field]
    if (typeof value !== 'string' || !value.trim()) {
      findings.push(['error', `${field} must be a nonempty string`])
    } else if (/[\0\r\n]/.test(value)) {
      findings.push(['error', `${field} must be a single line`])
    }
  }

  if ('expected_exit' in fields) {
    const expected = fields.expected_exit
    // JavaScript reads 0.0 as the integer 0; Python does not.
    const isWritten = /"expected_exit"\s*:\s*-?\d+\s*[,}]/.test(body)
    if (typeof expected !== 'number' || !isWritten || !Number.isInteger(expected) || expected < 0 || expected > 255) {
      findings.push(['error', 'expected_exit must be an integer from 0 to 255'])
    }
  }

  if (!('evidence' in fields)) {
    findings.push(['warning', 'no evidence: name the output that proves the check'])
  } else if (typeof fields.evidence !== 'string' || !fields.evidence.trim()) {
    findings.push(['error', 'evidence must be a nonempty string'])
  } else if (BARE_EVIDENCE.has(fields.evidence.trim().toLowerCase())) {
    findings.push(['warning', `evidence "${fields.evidence.trim()}" does not say what output proves the check`])
  }

  const command = typeof fields.command === 'string' ? fields.command : ''
  for (const token of command.match(PLACEHOLDER_RE) ?? []) {
    findings.push(['warning', `placeholder ${token} left in the command`])
  }

  return { kind: 'command', label: clip(command || body, 60), findings }
}

const worst = (severities: GoalSeverity[]): GoalSeverity | 'ok' =>
  severities.includes('error') ? 'error' : severities.includes('warning') ? 'warning' : severities.includes('note') ? 'note' : 'ok'

export function lintGoal(goal: GoalBlock): GoalLint {
  const lines = goal.block.split('\n').map(line => line.trim().toLowerCase())
  const has = (heading: string, legacy?: string) =>
    lines.includes(`${heading}:`) || (legacy !== undefined && lines.some(line => line.startsWith(legacy)))
  const sections: GoalSections = {
    doneWhen: has('done when', 'done only when'),
    constraints: has('constraints', 'constraints:'),
    verification: has('verification', 'verification:'),
    ifBlocked: has('if blocked'),
  }

  const findings: GoalFinding[] = []
  const add = (severity: GoalSeverity, message: string, check: number | null = null) =>
    findings.push({ severity, message, check })

  if (goal.chars > GOAL_LIMIT) {
    add('error', `${goal.chars.toLocaleString('en-US')} characters; the limit is 4,000`)
  }
  if (!sections.doneWhen) add('error', 'missing Done when:')
  if (!sections.constraints) add('error', 'missing Constraints:')
  if (!sections.verification) add('error', 'missing Verification:')
  if (!sections.ifBlocked) add('note', 'no If blocked: section (optional)')
  for (const diagnostic of goal.diagnostics) add('error', diagnostic)

  const checks: GoalCheck[] = sectionItems(goal.block, 'verification').map((item, at) => {
    const index = at + 1
    const result = lintCheck(item)
    for (const [severity, message] of result.findings) add(severity, message, index)
    return { index, kind: result.kind, label: result.label, severity: worst(result.findings.map(([s]) => s)) }
  })

  return {
    sections,
    checks,
    findings,
    errors: findings.filter(finding => finding.severity === 'error').length,
    warnings: findings.filter(finding => finding.severity === 'warning').length,
  }
}
