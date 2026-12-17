// The goal-orchestrator mod's $.state contract. See MOD_SPEC.md, "State".

export type GoalRoute = 'guided' | 'autonomous'

export type GoalMode = 'draft' | 'run'

/** `default` until a phrase in the person's own prompt states it. */
export type GoalSource = 'default' | 'stated'

/** What the mod observed. Never "active": Claude Code shows that itself. */
export type GoalLifecycle =
  | 'none'
  | 'drafted'
  | 'submitted'
  | 'cleared'
  | 'proposed'
  | 'approved'
  | 'declined'

export type GoalStatus = {
  isActive: boolean
  route: GoalRoute
  routeSource: GoalSource
  mode: GoalMode
  modeSource: GoalSource
  /** The person's latest prompt was nothing but a run order. */
  isPlainOrder: boolean
  lifecycle: GoalLifecycle
  lifecycleAt: number | null
  /** The draft-mode context note was attached since the last switch to draft. */
  hasReminded: boolean
}

export type GoalSeverity = 'error' | 'warning' | 'note'

export type GoalFinding = {
  severity: GoalSeverity
  message: string
  /** The Verification bullet it belongs to (1-based), or null for the block. */
  check: number | null
}

export type GoalCheck = {
  index: number
  kind: 'command' | 'file' | 'manual' | 'prose'
  label: string
  severity: GoalSeverity | 'ok'
}

export type GoalSections = {
  doneWhen: boolean
  constraints: boolean
  verification: boolean
  ifBlocked: boolean
}

export type GoalDraft = {
  id: number
  at: number
  /** `answer`, or the goal.md path it was read from. */
  source: string
  /** The block as the person would submit it, starting with `/goal `. */
  text: string
  /** Characters after `/goal `, counted as scripts/goal_parsing.py counts them. */
  chars: number
  sections: GoalSections
  checks: GoalCheck[]
  findings: GoalFinding[]
  /** What the parser left out of `text` or could not place, or null for a clean goal. */
  cut: string | null
}

export type GoalNoticeKind = 'delegation' | 'goal-creation' | 'implementation' | 'separate-authority'

export type GoalNotice = {
  kind: GoalNoticeKind
  text: string
  isDenied: boolean
  at: number
}

export type GoalView = {
  isHidden: boolean
  draftIndex: number
  checkIndex: number
}

declare module 'claude-code' {
  interface PluginState {
    'goal-orchestrator': {
      status: GoalStatus
      drafts: GoalDraft[]
      notice: GoalNotice | null
      view: GoalView
    }
  }
}
