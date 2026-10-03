// Route, mode, and guard classification from the person's words and tool
// input. Pure: no `$`. See MOD_SPEC.md, "Route and mode inference" and "Guard".

import type { GoalMode, GoalRoute } from '../types'

/** The skill's own sentence (SKILL.md, "Choose whether execution is authorized"). */
export const DRAFT_SENTENCE =
  'Skill selection alone does not authorize implementation, goal creation, or delegation.'

export const PHRASES = {
  autonomous: 'Autonomous: choose the remaining implementation details yourself. Stay in draft mode.',
  guided: "Guided: let's discuss the remaining decisions before continuing.",
  run: 'Those decisions are settled; run it now.',
  draft: "Stay in draft mode; don't implement or delegate yet.",
} as const

type Pattern = { re: RegExp; value: string }

const ROUTE_PATTERNS: Pattern[] = [
  { re: /\bautonomous\s*:/gi, value: 'autonomous' },
  { re: /\brun autonomously\b/gi, value: 'autonomous' },
  { re: /\b(?:choose|pick|decide)\b[^.?!\n]{0,60}\b(?:yourself|on your own)\b/gi, value: 'autonomous' },
  { re: /\bguided\s*:/gi, value: 'guided' },
  { re: /\bask me\b/gi, value: 'guided' },
  { re: /\b(?:discuss|talk through)\b[^.?!\n]{0,60}\bbefore\b/gi, value: 'guided' },
]

const RUN_VERB = String.raw`(?:run|start|execute|pursue|launch|kick off)`

const DRAFT_PATTERNS: Pattern[] = [
  { re: new RegExp(String.raw`\b(?:do not|don't|dont|never|not)\s+(?:yet\s+)?${RUN_VERB}\b`, 'gi'), value: 'draft' },
  { re: /\b(?:do not|don't|dont)\s+(?:implement|delegate)\b/gi, value: 'draft' },
  { re: /\bnot yet\b/gi, value: 'draft' },
  { re: /\bhold off\b/gi, value: 'draft' },
  { re: /\b(?:back to|stay in)\s+draft\b/gi, value: 'draft' },
  { re: /\bdraft (?:it|this|a goal|the goal|only|mode)\b/gi, value: 'draft' },
  { re: /\bjust (?:plan|draft)\b/gi, value: 'draft' },
]

const RUN_PATTERNS: Pattern[] = [
  {
    re: new RegExp(
      String.raw`\b${RUN_VERB}\s+(?:it|this|that|the goal|this goal|the work|now|end[- ]to[- ]end)\b`,
      'gi',
    ),
    value: 'run',
  },
  { re: new RegExp(String.raw`\b(?:define|prepare|plan)\s+and\s+${RUN_VERB}\b`, 'gi'), value: 'run' },
  { re: /\brun autonomously\b/gi, value: 'run' },
  { re: /\bgo ahead\b/gi, value: 'run' },
]

const NEGATED_BEFORE = /(?:\bnot|n't|\bnever)\s+(?:yet\s+)?$/i

type Hit = { at: number; value: string }

function hits(text: string, patterns: Pattern[], isNegatable = false): Hit[] {
  const found: Hit[] = []
  for (const { re, value } of patterns) {
    for (const match of text.matchAll(re)) {
      const at = match.index ?? 0
      if (isNegatable && NEGATED_BEFORE.test(text.slice(Math.max(0, at - 16), at))) continue
      found.push({ at, value })
    }
  }
  return found
}

/** The latest statement wins: "draft it … then run it" ends in run. */
const latest = (found: Hit[]) => (found.length === 0 ? null : found.reduce((a, b) => (b.at >= a.at ? b : a)).value)

export function inferRoute(text: string): GoalRoute | null {
  return latest(hits(text, ROUTE_PATTERNS)) as GoalRoute | null
}

export function inferMode(text: string): GoalMode | null {
  return latest([...hits(text, DRAFT_PATTERNS), ...hits(text, RUN_PATTERNS, true)]) as GoalMode | null
}

const AUTHORITY: Array<[RegExp, string]> = [
  [/\bgit\s+(?:-\S+\s+(?:\S+\s+)?)*commit\b/, 'commit'],
  [/\bgit\s+(?:-\S+\s+(?:\S+\s+)?)*push\b/, 'push'],
  [/\bgh\s+pr\s+create\b/, 'open a pull request'],
  [/\bgh\s+pr\s+merge\b/, 'merge a pull request'],
  [/\b(?:npm|pnpm|yarn|bun)\s+publish\b/, 'publish a package'],
  [/\bdeploy\b/, 'deploy'],
]

/** What separate authority a Bash command needs (SKILL.md §2), or null. */
export function separateAuthority(command: string): string | null {
  for (const [re, label] of AUTHORITY) if (re.test(command)) return label
  return null
}

export const isGoalFile = (path: string) => /(?:^|[\\/])goal\.md$/i.test(path)

export const isOrchestratorSkill = (name: string) =>
  name === 'goal-orchestrator' || name.endsWith(':goal-orchestrator')

/** `/goal` arguments that clear the goal in Claude Code. */
const CLEAR_WORDS = new Set(['clear', 'stop', 'off', 'reset', 'none', 'cancel'])

/** What a `/goal` the person ran did: show status, clear, or set a condition. */
export function goalCommandKind(args: string): 'status' | 'clear' | 'set' {
  const first = args.trim().split(/\s+/)[0]?.toLowerCase() ?? ''
  if (!first) return 'status'
  return CLEAR_WORDS.has(first) ? 'clear' : 'set'
}
