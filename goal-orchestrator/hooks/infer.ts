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

type Hit = { at: number; value: string }

const hits = (text: string, patterns: Pattern[]): Hit[] =>
  patterns.flatMap(({ re, value }) => [...text.matchAll(re)].map(match => ({ at: match.index ?? 0, value })))

/** The latest statement wins: "draft it … then run it" ends in run. */
const latest = (found: Hit[]) => (found.length === 0 ? null : found.reduce((a, b) => (b.at >= a.at ? b : a)).value)

/** Typographic quotes as ASCII; each pasted code block becomes one backtick. */
const normalize = (text: string) =>
  text
    .replace(/[\u2018\u2019\u02bc]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/(```|~~~)[\s\S]*?(?:\1|$)/g, ' ` ')

export function inferRoute(text: string): GoalRoute | null {
  return latest(hits(normalize(text), ROUTE_PATTERNS)) as GoalRoute | null
}

const RUN_VERB = '(?:run|start|execute|pursue|launch|kick off)'

/** What can follow `stop` or `wait` when the goal itself is meant, not `stop the dev server`. */
const STOPPED = String.raw`(?: (?:now|here|there|please|for now|working|everything|it|on|a (?:moment|minute|second|sec)|(?:(?:the|this|that|all|any|all the) )?(?:goals?|run|work)|this|that))*`
const APPROVAL = String.raw`(?:(?:my|our|the|your|an?|further|explicit) )*(?:go[- ]ahead|approval|ok(?:ay)?|sign[- ]off|confirmation|signal|permission|review|reply|answer)\b`

/** Draft phrases, and words that take back an earlier order; `m`: a sentence can start on a new line. */
const DRAFT = new RegExp(
  [
    String.raw`\b(?:do not|don't|dont|never|not)\s+(?:yet\s+|(?:\w+\s+){0,3}to\s+)?(?:${RUN_VERB}|implement|delegate|proceed|continue|begin|go ahead|(?:create|set)(?: (?:a|the|any|this))?(?: new)? goals?)\b`,
    String.raw`(?:^|[.!?;] ?)(?:(?:please|ok(?:ay)?|actually|no|sorry|but|let's|(?:can|could|would|will) you)[,.!]? )*(?:(?:stop|wait|pause|hold|halt|cancel|abort)${STOPPED}(?=\W*$|[.,;!?])|(?:stop and |please )*(?:stop|wait|pause|hold) (?:for (?:me\b|${APPROVAL})|until\b)|(?:don't|do not)\W*$)`,
    String.raw`\b(?:never ?mind|not now)(?=\W*$|[.,;!?])|\bchanged my mind\b|\btake (?:that|it) back\b`,
    String.raw`\b(?:not yet|hold off|(?:back to|stay in) draft|draft (?:it|this|a goal|the goal|only|mode))\b`,
    String.raw`\b(?:just (?:plan|draft)|keep (?:planning|drafting))\b`,
  ].join('|'),
  'im',
)

// Leaving draft is an allow-list. The prompt must open with one of the orders
// below, and that whole sentence must match: an optional lead-in, the order, and
// endings from a closed list. Anything else leaves the mode as it was. A missed
// order costs one press of Authorize run; a wrong one lets Claude start work.

const any = (...options: string[]) => `(?:${options.join('|')})`

const LEAD = any(
  '(?:ok(?:ay)?|yes|please|great|thanks|approved|(?:looks|sounds) good|the draft looks good|those decisions are settled)[,.;!]?',
  '[$/](?:goal-orchestrator:)?goal-orchestrator|(?:guided|autonomous):|go ahead and',
)
const THE_GOAL = any('it', String.raw`(?:the|this)(?: (?:already )?(?:approved|proposed|drafted|revised|current|new))? (?:goal|work)`)
const DEFINED = `${any('define', 'prepare', 'plan')} and `
const USE_SKILL = String.raw`use (?:the )?[$/]?(?:goal-orchestrator:)?goal-orchestrator(?: skill)? to `
const PLANNED = any(
  'draft (?:it|the goal|a goal),? (?:and )?then ',
  String.raw`(?:resolve|settle) the (?:\w+ )?(?:questions|decisions),? (?:and )?then `,
)
const BUDGET = any(String.raw`\d[\d,]*k?[- ]token budget`, String.raw`native token budget of \d[\d,]*k?`)
const ENDING = any(
  "now|immediately|autonomously|please|end[- ]to[- ]end|from here|fire and forget|i'm walking away",
  'in (?:this|the current|a new)(?: codex)? task|as a new(?: codex)? task|using the current task as its destination',
  `in claude code|with one agent|with a ${BUDGET}`,
)
const OUTWARD = '(?:commit|push|deploy|publish|merge|delegate)'
const LIMIT = String.raw`,? (?:but |and )?(?:don't|do not) ${OUTWARD}(?:(?:,|,? or) ${OUTWARD})*`
/** The one open ending: what a newly defined goal is for, up to the end of the sentence. */
const TASK = '(?<task>(?: (?:to|for|that)|:) (?:[^.!?;()`]|\\.(?=\\S))+)'

const RUN = new RegExp(
  `^(?:${LEAD} )*${any(
    `${PLANNED}?${RUN_VERB} ${THE_GOAL}`,
    'run autonomously',
    `handle ${THE_GOAL}(?= end[- ]to[- ]end)`,
    `(?<defined>${any(DEFINED, `${USE_SKILL}(?:${DEFINED})?`)}${RUN_VERB} (?:${THE_GOAL}|this|a(?: new)? goal))`,
  )}(?:,? ${ENDING})*(?:${LIMIT}|${TASK})?(?:[.!](?= )|[.!]?$)`,
  'i',
)
const CONDITION = any(
  'if|when|once|after|unless|until|till|before|whether|assuming|provided|providing|pending|in case|(?:as|so) (?:soon|long) as|should (?:the|all|any|it|this|that|ci|tests?|checks?|i|we)',
  String.raw`subject to|contingent|condition(?:al|ally|ed)?|depend(?:s|ent|ing)|in the event|permitting|only(?! where)`,
)
const HEDGE = any(
  CONDITION,
  'should|maybe|or|but|only|not|never|no|wait|stop|hold|later|tomorrow|tonight|actually',
)
const SIGN_OFF = String.raw`\b(?:approv|confirm|permission|sign(?:ed)?[- ]off|go[- ]ahead|(?:my|our) (?:ok|signal|word|say-so))`
/** "Let me know when you're done": a request for a report, not a condition. */
const REPORT = new RegExp(
  String.raw`\b(?:let me know|tell me|ping me|notify me|report(?: back)?|summarize|stop)(?: \w+)? (?:when|once|if) (?:you|it|everything|all)(?:'re|'s|'ve| are| is| have| get)?(?: \w+)? (?:done|finished|complete|stuck|blocked)\b`,
  'gi',
)
const HEDGED_TASK = new RegExp(String.raw`\b${HEDGE}\b|n't\b|${SIGN_OFF}`, 'i')
/** Later words that take the order back or put it off, or ask something straight after it. */
const TAKEN_BACK = new RegExp(
  [
    String.raw`^(?:${HEDGE}\b|\W|[^.!]*\?)|${SIGN_OFF}|\b${CONDITION}\b`,
    String.raw`\b(?:yet|first|ask me|cancel|second thought|wait|hold|pause|start|begin)\b|\b(?:don't|do not)(?: do\b|\W*$)`,
  ].join('|'),
  'i',
)

export function inferMode(text: string): GoalMode | null {
  const lines = normalize(text).replace(/\s*\n\s*/g, '\n').replace(/[^\S\n]+/g, ' ').trim()
  // Both forms have the same length, so the order ends at the same place in each.
  const words = lines.replace(/\n/g, ' ')
  const order = RUN.exec(words)
  const end = order?.[0].length ?? 0
  const rest = words.slice(end).trim()
  const { task, defined } = order?.groups ?? {}
  // A task can run over several lines, and a later line can take the order back.
  if (DRAFT.test(rest) || DRAFT.test(lines.slice(end).trim())) return 'draft'
  const [, ...laterLines] = task === undefined ? [] : lines.slice(0, end).split('\n')
  if (DRAFT.test(laterLines.join('\n'))) return 'draft'
  if (order === null) return null
  if (task !== undefined && (defined === undefined || HEDGED_TASK.test(task))) return null
  return TAKEN_BACK.test(rest.replace(REPORT, 'report')) ? null : 'run'
}

/**
 * The whole prompt is one run order from the closed list, with no open ending and
 * nothing after it. Unlike `inferMode`, this cannot misread a condition.
 */
export function isPlainOrder(text: string): boolean {
  const words = normalize(text).replace(/\s+/g, ' ').trim()
  const order = RUN.exec(words)
  return order !== null && order[0].length === words.length && order.groups!.task === undefined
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
