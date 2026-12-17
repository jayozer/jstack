# Goal Orchestrator mod: spec v2

Revised 2026-10-03 after a review of v1. API names below were checked against
the declarations Claude Code 2.1.288 writes for mods, and again on 2026-12-16
against 2.1.349. The prototype in `hooks/` implements this spec.

## Purpose

An interactive Claude Code mod inside the existing `goal-orchestrator` plugin.
It shows what the skill is doing (route, draft or run, the state of the goal
handover), lints every `/goal` draft against the skill's own rules, and makes the
handover one keypress away. It never claims more than Claude Code itself shows.

Keep `skills/goal-orchestrator/SKILL.md` as is. The mod sits beside the skill.

## Ground rules

1. **Local types are the authority.** Use only hooks and `$` calls declared in the
   types Claude Code writes when it loads the plugin from a folder
   (`.claude-plugin/types/claude-code/index.d.ts`). That folder is generated per
   build and is not committed. There is no `$.goal`.
2. **The user submits.** `/goal` is the user's command. The mod never submits a
   prompt or runs a command that changes goal state or authorization. A button
   that would change what Claude does puts text in the prompt box
   (`$.prompt.fill`) and the user presses Enter.
3. **No "active" or "launched".** Claude Code draws its own `◎ /goal active`
   indicator. The mod reports only what it observed: a draft, a `/goal` the user
   ran, a `/goal clear`, a goal tool call (`SetGoal`) and its result.
4. **Permissions stay as they are.** No `tool.check` hook. `tool.call` hooks never
   answer `{ result }`. Nothing changes the permission mode or sandbox. The one
   rewrite is forcing the goal tool's `ask_user` to `true` in draft mode, which
   adds an approval rather than removing one.
5. **Quiet until used.** Nothing draws until the skill runs in this session:
   `skill.prompt` for `goal-orchestrator` or `goal-orchestrator:goal-orchestrator`.
6. **Never block a prompt.** `prompt.submit` never answers `{ drop }`.

## State

Kept in `$.state` under `goal-orchestrator`, declared on `PluginState` in
`types/index.d.ts`, so it survives a hot reload. `$.state` is per session; a
resumed session starts empty, which is the honest answer.

| Key | Holds |
| --- | --- |
| `status` | `isActive`, `route` (`guided` or `autonomous`), `routeSource` (`default` or `stated`), `mode` (`draft` or `run`), `modeSource`, `lifecycle`, `lifecycleAt`, `hasReminded` |
| `drafts` | The last 5 linted `/goal` blocks: source (`answer` or a `goal.md` path), time, raw text, character count, findings, and what the parser rejected, if anything |
| `notice` | The current guard warning, or `null` |
| `view` | `isHidden`, `draftIndex`, `checkIndex` (what the band and pane have selected) |

Lifecycle values: `none` (skill active, no draft), `drafted`, `submitted` (the user
ran `/goal <condition>`), `cleared` (the user ran `/goal clear` or an alias),
`proposed` (Claude called the goal tool), `approved`, `declined`.

`session.end` with `reason: 'clear'` resets everything: `/clear` removes any goal
and starts a new conversation, and no `session.start` follows it.

## Route and mode inference

Only while the skill is active. Read from prompts whose origin is the person
(`composer`, `bridge`) or the SDK, never from a plugin's own prompt.

- **Route.** `Autonomous:` or "choose … yourself" or "run autonomously" selects
  Autonomous. `Guided:` or "ask me" or "discuss … before" selects Guided.
  Otherwise unchanged. Default: Guided.
- **Mode.** Default: Draft. Run authority carries forward, as `SKILL.md` says.
  Inference deliberately prefers draft. A missed run order costs one press of
  **Authorize run**; a wrong one lets Claude start work. So the run rule is a short
  allow-list, and it is fine for it to miss real orders such as "I'd like you to run
  it now".
  - *Run:* the prompt opens with an order, and the whole sentence is that order: an
    optional lead-in ("OK,", "Autonomous:", "Those decisions are settled;"), a run
    verb (run, start, execute, pursue, launch, kick off) with "it", "the goal", or
    "the work", and endings from a closed list (now, in this task, with a token
    budget, "but don't push"). "Run autonomously", "handle it end to end", and
    "draft it, then run it" count too. After "define and" or "Use goal-orchestrator
    to", the object may also be "a goal" or "this", and one open ending may name the
    task ("to fix the login tests"), unless it holds a question, a condition, or a
    negation.
  - Text after the order cancels it if it opens with a negation, asks a question
    straight away, or anywhere in it states a condition or mentions approval.
    "Let me know when you're done" is a report request, not a condition.
  - *Draft:* "draft it", "don't start, run, implement, or delegate", "not yet",
    "hold off", "back to draft", "keep planning", unless a run order follows in the
    same sentence. After a run order, they win.
  - *Taking a run order back* also returns to draft: a sentence that is only "stop",
    "wait", "pause", "cancel it", or similar, "wait for my go-ahead", "do not
    proceed", "do not create a goal", "never mind". "Stop the dev server" is not one.
    `/goal clear` returns to draft too.
  - Anything else leaves the mode as it was. Typographic quotes count as plain ones,
    and a fenced code block is never an order.
- The band labels the result **(inferred)** until a phrase states it.
- On the first draft-mode prompt after activation, and again after any return to
  draft, `prompt.submit` attaches one hidden `context` note for the model:
  "goal-orchestrator: draft mode, read from the wording. An unambiguous request
  from the user to run it now overrides this note. Skill selection alone does not authorize
  implementation, goal creation, or delegation." A missed run order therefore does
  not stop Claude from following the person. It does not repeat on every prompt.

A small-model classifier (`$.model.classify`) is a possible later upgrade. It is
not in v2: it costs a model call per prompt and cannot be tested offline.

## Guard

A `userConfig` option, `guard`, set in `/config`: `off`, `warn` (default),
`deny`. It applies only while the skill is active.

| Mode | Tool call | `warn` | `deny` |
| --- | --- | --- | --- |
| Draft | `Agent` (delegation) | Runs; band warning | Denied with the skill's sentence |
| Draft | `SetGoal`, or `ProposeGoal` on older versions | `ask_user` forced to `true`; band warning | Denied with the skill's sentence |
| Run | `SetGoal` or `ProposeGoal` | Unchanged | `ask_user` forced to `true`, unless the latest prompt is only a run order |
| Draft | `Edit`, `Write`, `NotebookEdit` (not `goal.md`) | Runs; band warning | Runs; band warning |
| Any | Bash with `git commit`, `git push`, `gh pr create`, `gh pr merge`, a package `publish`, or `deploy` | Runs; band warning | Runs; band warning |

Why the split: draft mode withholds implementation, goal creation, and
delegation, which map cleanly to tool names. Commits, pushes, PRs, and deploys
are separate authority even in run mode (`SKILL.md` §2), and the mod cannot tell
whether the user's request included them, so it only warns. The deny text is the
skill's own sentence: "Skill selection alone does not authorize implementation,
goal creation, or delegation."

The mode is a reading of ordinary words, and no list covers every way to set a
condition or take an order back. So `deny` does not rely on it to skip a dialog: a
goal starts without one only when the person's latest prompt is, in full, a run order
from the closed list, with no open task ending and nothing after it. `warn` is for
people who accept the reading, including for unattended runs.

The goal tool is `ProposeGoal` in 2.1.288's tool types and `SetGoal` in 2.1.349's,
with the same input (`condition`, `ask_user`). One helper, `isGoalTool`, matches
both. The tool is not in the public `/goal` docs and may be gated. The mod handles
it if it appears and never depends on it.

## Goal lint

**Where blocks come from.**

- `turn.complete` on the main loop (`e.agentId` unset): `e.answer`, the turn's
  final visible text. A block in an earlier message of a multi-step turn is
  missed; scanning `session.append` would catch it and is left for later.
- `tool.call` for `Write` or `Edit` on a path ending in `goal.md`: after
  `await next(e)`, read the file with `$.fs.read` (an `Edit` only carries
  fragments).

**Block finder.** A port of `find_goal_block_records` from
`scripts/goal_parsing.py` for the Claude runtime: lifecycle forms (`/goal` alone,
`clear`, `stop`, `off`, `reset`, `none`, `cancel`) are not goals; plain section
headings; blank lines allowed before a heading or bullet; a fenced (``` or `~~~`) or `#` line
ends the block. Its character count must equal Python's `raw_character_count`,
which `benchmark_goals.py` holds to 4,000.

**Cut-off goals.** A block can end before the goal does, and the text after that
point would be lost. Both ports name the first rejected line and its text in a
diagnostic, and both treat it as a failure: an error here, an issue in
`benchmark_goals.py`, exit 2 from `extract_goal.py`. Lost text is a section heading
in another form (`**If blocked:**`), a line or bullet outside the format, a
`Command:` record that wraps, or anything left before the goal's own closing fence,
matched by character and length as Markdown does. After an unfenced goal it is a
code block with no prose in between, or a section heading before the next markdown
heading. Conversation after an unfenced goal is a normal end, and later code blocks
in it are ignored.

**Records.** Finding the block is lenient; deciding what may run is not. A
`Command:` bullet is a check only in the goal's first `Verification:` section, at
the same indentation as that section's other bullets, with nothing above it, from the
first heading on, except headings at the goal's own indentation, bullets up to three
spaces further in, blank lines, and wrapped text indented under a bullet. A `Command:`
bullet anywhere else is a diagnostic, and so is a comment left open on a line of the
goal, or a hidden control character. A goal with a diagnostic has no checks to run,
and the mod does not stage or copy it. A goal inside an HTML comment is skipped,
wherever on a line the comment opened; `<!--` in inline code, in a code fence, or in
a `Command:` record opens nothing. A fence inside a list or quote can be misread, so
a goal that is commented out only when fences are read as plain text gets a
diagnostic instead.

**Rules.**

| Severity | Rule |
| --- | --- |
| Error | Over 4,000 characters |
| Error | Missing `Done when:`, `Constraints:`, or `Verification:` |
| Error | A parser diagnostic: part of the goal was cut off, or a record is out of place (see above) |
| Error | A `Command:` record that is not single-line JSON, is wrapped in backticks, has an empty `command` or `cwd`, an `expected_exit` that is not an integer from 0 to 255, or an unknown or duplicate field |
| Warning | A `Command:` record with no `evidence`, or a bare one: `stdout`, `output`, `passes`, `full output`, `clean output` |
| Warning | A placeholder left in: `<…>` or `[TEST COMMAND]` |
| Note | No `If blocked:` section (optional in `SKILL.md`) |

`evidence` is optional in `references/verification.md`, so a missing or bare value
is a warning, not an error. `SKILL.md` section 4 says what it must name.

The mod shows findings. It never edits the goal.

**Parity.** `scripts/gen_mod_fixtures.py` runs the Python extractor over
`examples/goal-templates/`, `examples/verification-goal.md`, and a list of cut-off
and normal endings, and writes `hooks/fixtures.generated.ts`. A mod test asserts
that the mod finds the same blocks with the same counts and diagnostics, and no
errors in the examples. CI regenerates the file and fails if
it changed.

## Interface

### Band above the prompt

A `ui.render` hook on `AbovePrompt`. It yields with `next(e)` while
`e.props.hasSurvey`, before the skill runs, or while hidden. Buttons have digit
hotkeys; the person reaches them with ctrl+x tab or a click. `e.props.isCollapsed`
changes nothing: Claude Code hides a collapsed band itself and still expects its row.

```text
 ◇ Goal Orchestrator · Guided · Draft (inferred) · no goal yet
   [ 1 Inspector ]  [ 2 Switch to Autonomous ]  [ 3 Authorize run ]  [ x Hide ]

 ◇ Goal Orchestrator · Guided · Draft · handover ready · 2,148/4,000 · ⚠ 2
   [ 1 Inspector ]  [ 2 Put /goal in prompt ]  [ 3 Copy ]  [ 4 Ask Claude to fix ]  [ 5 Authorize run ]

 ◇ Goal Orchestrator · /goal submitted 14:02 · Claude Code shows its state
   [ 1 Inspector ]  [ 2 Goal status ]  [ 3 Put /goal clear in prompt ]

 ⚠ Draft mode: Claude started a subagent. Skill selection alone doesn't authorize that.
   [ 1 Authorize run ]  [ 2 Keep drafting ]  [ x Dismiss ]
```

### Goal Inspector pane

Opened by the Inspector button or `/goal-orchestrator-status`, at any width
because the person asked. The mod never opens it unasked.

```text
╭─ Goal Inspector ────────────────────────────────────────────────────────╮
│ Guided · Draft (inferred) · handover ready                              │
│ Draft  [ #2 of 2 · 14:01 ▾ ]                                            │
│ Size   ██████████████░░░░░░░░░░░░░░  2,148 / 4,000                      │
│ Sections  ✓ Done when  ✓ Constraints  ✓ Verification  · If blocked      │
│ Checks [ ⚠ Command  npm run lint ▾ ]                                    │
│ ⚠ evidence "stdout" does not say what output proves the check.          │
│ /goal Fix password-reset token expiration without changing the …        │
│ [ 1 Put /goal in prompt ] [ 2 Copy ] [ 3 Ask Claude to fix ]            │
│ [ 4 Authorize run ] [ Close ]                                           │
╰─────────────────────────────────────────────────────────────────────────╯
```

The draft and check pickers are `Select` elements. The goal text is drawn as
`Code`. The size bar is text sized to `e.props.bodyColumns`.

### What each control does

| Control | Effect |
| --- | --- |
| Inspector | `$.ui.open({ id: 'goal-inspector' })` |
| Put /goal in prompt | `$.prompt.fill` with the latest block, `mode: 'replace'`. Not offered for a cut-off goal |
| Put /goal clear in prompt | `$.prompt.fill` with `/goal clear` |
| Copy | `$.ui.copy` with the block, on the surface that was pressed. Not offered for a cut-off goal |
| Ask Claude to fix | `$.prompt.fill` with a request naming each finding |
| Switch route | `$.prompt.fill` with the other route's phrase from `SKILL.md` |
| Authorize run | `$.prompt.fill` with "Those decisions are settled; run it now." Draft mode only; with a draft, only for the latest one, and not if it is cut off |
| Keep drafting | `$.prompt.fill` with "Stay in draft mode; don't implement or delegate yet." |
| Goal status | `$.command.run({ command: 'goal' })`, which only displays state |
| Hide | Hides the band; the status line remains; `/goal-orchestrator-status` shows it again |
| Dismiss | Clears the warning |

### Status line, toast, commands

- **Status line** (`$.ui.status`), while the skill is active: `goal: Guided ·
  Draft · ⚠2`. The only display in VS Code, which has no band.
- **Toast**, once per new draft with errors: "Goal draft: 1 error, 2 warnings".
- **`/goal-orchestrator-status`** opens the Inspector, shows the band again, and
  prints a one-line summary.
- **`/goal-orchestrator-handover`** puts the latest block in the prompt and copies it.
  For a cut-off goal it stages nothing and says which line to fix.

### Surfaces

| Surface | What shows |
| --- | --- |
| Terminal | Everything. Fullscreen docks the pane beside the transcript; the main screen opens it above the prompt. |
| Desktop app (Code tab) | Everything, in the app's own style |
| VS Code | No band (`AbovePrompt` is terminal and desktop only); status line, pane, commands |
| Mobile | No `Select`: the pane shows the latest draft and its first finding, buttons only |

## Files

```text
goal-orchestrator/
  .claude-plugin/plugin.json      # 2.3.0; "types": "./types/index.d.ts"; userConfig.guard
  hooks/hooks.json                # { "hooks": {}, "modules": ["./register.tsx"] }
  hooks/register.tsx              # events, band, pane, commands
  hooks/lint.ts                   # block finder and lint; pure, no $
  hooks/infer.ts                  # route, mode, and guard classification; pure
  hooks/fixtures.generated.ts     # written by scripts/gen_mod_fixtures.py
  hooks/*.test.ts                 # run by claude plugin test
  types/index.d.ts                # PluginState contract
  scripts/gen_mod_fixtures.py
  scripts/check_mod_types.py      # fails on TypeScript errors in hooks/
  MOD_SPEC.md                     # this file
```

- Add `goal-orchestrator/.claude-plugin/types/` to `.gitignore`.
- Skills stay auto-discovered; `plugin.json` does not list them.
- No new marketplace entry. Install stays `/plugin install goal-orchestrator@jstack`.
- README: what the mod shows, that a handover is not an active goal, that it was
  tested on 2.1.349, and that the mod API is marked early access.

## Out of scope

- Rewriting the Codex or Kimi adapters, or replacing native `/goal`.
- Submitting `/goal`, or claiming a launch the user did not submit.
- Committing, pushing, deploying, or changing permissions.
- Porting the Python helpers beyond the block finder. No `$.process.run`.
- The `SKILL.md` evidence wording; that landed separately in 2.3.0.
- Updating `references/claude-code.md` for the goal tool; that is a separate change.
- `$.model.classify` and `session.append` scanning.
- Publishing to the claude.ai directory.

## Done when

1. `claude plugin validate ./goal-orchestrator` and `claude plugin validate .`
   pass, and the first lists hooks that include `skill.prompt`, `turn.complete`,
   `prompt.submit`, `tool.call`, `command.run`, `session.end`, and `ui.render`
   for `AbovePrompt` and `Pane`, and no `tool.check`.
2. `claude plugin test ./goal-orchestrator` passes, with tests that show:
   - no band before the skill runs;
   - Guided and Draft after a bare skill invocation;
   - "run the tests" leaves Draft; "define and run this goal" sets Run; questions,
     conditions, and descriptions leave the mode as it was;
   - an oversized draft and a check without `cwd` are errors; `evidence: "stdout"`
     is a warning; the lifecycle stays `drafted`;
   - every block in the generated fixtures is found with Python's count and
     diagnostics;
   - a cut-off goal needs fixes and is neither staged nor copied;
   - a `/goal` the user runs sets `submitted`; `/goal clear` sets `cleared`;
   - "Put /goal in prompt" fills the prompt and submits nothing;
   - in draft with `guard: deny`, `Agent`, `SetGoal`, and `ProposeGoal` are denied
     and `git status` is not;
   - `/clear` resets the state.
3. CI runs `claude plugin test ./goal-orchestrator`, fails if regenerating
   `hooks/fixtures.generated.ts` changes it, and fails on TypeScript errors in the
   mod (`scripts/check_mod_types.py`).
4. `claude --plugin-dir ./goal-orchestrator` shows the band after
   `/goal-orchestrator:goal-orchestrator`; editing the module hot-reloads it and
   the state survives. (Manual check.)
5. `/goal-orchestrator:goal-orchestrator` still resolves and
   `bash scripts/smoke_test.sh` still passes.
6. The README says a handover is not an active goal, in the sense of
   `references/claude-code.md`.

## Implementation notes

Learned while building the prototype on 2.1.288 and checking it on 2.1.349:

- `claude plugin validate` reads `$.state` references from source, so each
  `atom({ plugin, key })` spells both as string literals, not a constant.
- `<>…</>` draws as a column. A row of buttons is a plain array inside a
  `Box flexDirection="row"`.
- On mobile, branch on `e.surface === 'mobile'` rather than checking whether
  the element table has `Select`.
- A test's `$` has no `$.state`. Tests assert on what the band and pane draw,
  and on what the mod asked of the test's stand-in hooks (prompt fills, status
  lines, copies). Every engine call the mod makes needs a stand-in there.
- `claude plugin validate` reports TypeScript errors as warnings and exits 0, which
  is how the goal tool's rename went unnoticed. `--strict` also fails on a missing
  icon, so `scripts/check_mod_types.py` reads the `--json` report instead.
- `claude plugin test` and `claude plugin validate` run without a login, so CI
  can run both.

## Open questions

- Should the band show by default, or only the status line until the person
  opens the Inspector?
- Is `warn` the right default for the guard?
- `Put /goal in prompt` replaces whatever is in the prompt box. Should it append
  instead?

## Changes from v1

| v1 | v2 | Why |
| --- | --- | --- |
| Deny on `prompt.submit` | Never; attach a `context` note once | `prompt.submit` can only `drop`, which discards the person's prompt |
| Bash guard on commit, push, deploy unless a run is authorized | Tool-name guard for draft; warn-only for commit, push, deploy in any mode | Matches `SKILL.md`: those are separate authority even in run mode |
| `evidence` required | Missing or bare `evidence` is a warning | `references/verification.md` makes it optional |
| Band from `session.start` | Band after `skill.prompt` | No noise in sessions that never use the skill |
| `.mjs` module | `register.tsx` | JSX and type checks |
| Lifecycle stops at pending-user-submit | Observes `/goal`, `/goal clear`, `ProposeGoal` | `command.run` fires for built-in commands |
| "No model-callable Goal tool" | `ProposeGoal` handled if present | Declared in 2.1.288's tool types |
| `/goal-orchestrator-copy-handover` | `/goal-orchestrator-handover` | It fills the prompt as well as copying |
| Status band only | Band, Inspector pane, status line, toast | Interactive handover and lint review |
| No tests | `claude plugin test` and Python parity fixtures | Repeatable checks in CI |
