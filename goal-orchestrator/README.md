# Goal Orchestrator

**Turn broad requests into safe, measurable goals and verified results, in any major coding agent.**

> The host's native goal feature keeps the work going. Goal Orchestrator plans the work and prepares the goal, and does the work itself where the host has no goal feature.

Works in Codex, Claude Code, Kimi Code, Muse Code, OpenCode, Google Antigravity, Grok Build and Cursor, GitHub Copilot CLI, and Pi, and in other agents that load skills. See [what was tested where](#hosts-and-launch-paths).

**How to use:** See the [usage guide](GUIDE.md#how-to-use-the-skill-in-codex) for Guided and Autonomous prompts, follow-up questions, route switching, a draft-to-run walkthrough, native Goal commands, and optional terminal helpers.

## What Goal Orchestrator Does

Use Goal Orchestrator when a request needs more structure before long-running execution. It helps the agent:

- inspect the actual workspace before defining the work;
- resolve consequential decisions with you in Guided, or choose implementation defaults within your boundaries in Autonomous;
- turn a broad request into an execution-ready brief;
- decide whether the task is verifiable, safe and authorized, and bounded;
- draft a native goal with measurable completion criteria;
- launch the goal, or start the work, only when the user explicitly requests execution;
- coordinate independent subagents during an explicit run when useful; and
- verify the real result before completion.

The skill works across coding, research, documentation, design, and other bounded workflows. It does not grant permissions, publish changes, or make unsafe work autonomous.

## Hosts and launch paths

In draft mode nothing is launched on any host. When you ask for a run, the skill picks a path by what the agent can do:

1. **The agent has tools to read, create, and complete a goal:** it checks for an unfinished goal, creates yours, reads it back, and works under it.
2. **Only you can type `/goal`:** it hands you the exact text and stops. If nobody can type it (`claude -p`, `opencode run`, a subagent), it uses path 3.
3. **There is no native goal:** it does the authorized work in the session from the brief, checks every criterion, and says that nothing continues the work after the session stops. It also uses this path on any host when you say to go ahead without a goal.

| Host | Usual path | Evidence |
| --- | --- | --- |
| Codex | 1 | Draft and goal launch tested (0.177.4) |
| Claude Code | 2; 3 in `claude -p` | Draft and path 3 tested (2.1.349) |
| Kimi Code | 1 | Goal launch tested (2.8.0) |
| Muse Code | 1 | Goal launch tested (1.5.0) |
| OpenCode | 2; 3 in `opencode run` | Draft and path 3 tested (2.5.1); `/goal` from its release notes |
| Google Antigravity, Grok Build, GitHub Copilot CLI | 2 | From the docs, not tested |
| Cursor | Depends on what the session offers | From the docs, not tested |
| Pi | 3 | From the docs, not tested |
| Any other agent | Depends on what the session offers | Not tested |

The live tests ran on 2026-12-16 without a person at the keyboard (`codex exec`, `claude -p`, `kimi -p`, `muse exec`, `opencode run`), each on one small bug fix. Typing a handed-over `/goal` and long-running goals were not tested.

## Choose the Smallest Workflow

| Situation | Use |
| --- | --- |
| The outcome, scope, constraints, and verification are already clear | Native `/goal` |
| The request is broad or its finish line still needs definition | `$goal-orchestrator` |
| The task is small, conversational, or open-ended | A normal prompt |
| The work needs production, destructive, credential, financial, or publication approval | Supervised work with explicit approval points |

### Use `/goal` Directly

Use native Goal mode for an already-understood, bounded task:

```text
/goal Fix password-reset token expiration without changing the database schema.

Done when:
- Expired tokens are rejected and valid tokens still work.
- A regression test covers both cases.

Constraints:
- Do not add dependencies, commit, push, or deploy.

Verification:
- Run the focused authentication tests and the full test suite; show each summary line.
- Review the final diff for unrelated changes; show `git diff --stat`.
```

### Use `$goal-orchestrator`

Use the skill when the agent needs to discover what done means. These examples use Codex's `$` mention; other hosts [invoke it differently](#install-and-confirm-discovery):

```text
Use $goal-orchestrator to turn the authentication redesign into an execution-ready brief and native Codex goal. Draft it, but do not start it.
```

To authorize execution, say so explicitly:

```text
Use $goal-orchestrator to prepare and run this work end to end. Use independent subagents only where they materially help, and do not commit or push.
```

That launches in the current task by default. To route the run elsewhere, request a separate task explicitly:

```text
Use $goal-orchestrator to launch this as a new Codex task.
```

For Git projects, the new task starts in a Codex worktree by default. A requested branch/ref or the current working tree is used only when you name that starting state. A new branch is created only when you ask for that exact name. The parent task keeps any existing Goal, and the new task creates and verifies its own Goal.

### Choose Guided or Autonomous

**Guided** is the default: inspect first, then ask about consequential unresolved architecture, product, and acceptance decisions, with recommendations where supported. Skip questions already answered by the workspace or conversation.

**Autonomous** lets the agent choose implementation details within your boundaries and record consequential assumptions. It still asks when required information or authority is missing.

```text
$goal-orchestrator Guided: Inspect this feature request and ask about architecture and product direction before drafting the goal.
```

```text
$goal-orchestrator Autonomous: Define and run this goal. Choose an approach consistent with the existing architecture. Preserve public APIs; do not commit, push, or deploy.
```

These labels are prompt conventions, not new commands. The route controls decisions; **draft/run** controls execution. Selecting the skill by itself uses **Guided + draft**. Selecting Autonomous alone also stays in draft mode. Neither creates a goal, implements changes, or spawns subagents without execution authority.

Switch naturally with "Let's discuss this decision before continuing" or "Those decisions are settled; run autonomously from here." Preserve agreed scope and prior authorization; continue an existing Goal rather than replacing it. See the [route walkthrough](GUIDE.md#guided-or-autonomous) for questions, launch behavior, and examples.

## The Goal Artifact

The portable native goal format is:

```text
/goal <specific outcome>

Done when:
- <measurable acceptance criterion>

Constraints:
- <scope, compatibility, approval, or non-goal boundary>

Verification:
- <command and the printed output that proves it, or the observation or review evidence to show>

If blocked:
- <report attempts, unmet criteria, and what would unblock progress; follow the host's stopping rules>
```

The goal body must be no more than 4,000 characters. Put background detail in the preceding brief or a referenced file. Each verification bullet names the output that proves it. Claude’s evaluator needs that evidence in the conversation; every host needs a reviewable completion record. On a host with no `/goal`, paste the text as an ordinary prompt without the `/goal ` prefix. Use the selected runtime reference for budgets, stops, and user controls. A limit reached is unfinished work.

## Codex Goal Lifecycle

- `/goal` starts or displays a goal.
- `/goal edit` revises the objective.
- `/goal pause` and `/goal resume` control execution.
- `/goal clear` removes the goal.
- One unfinished native goal can be active in a task at a time.

An active Goal blocks another Goal in the same task, not a Goal in a separate task. Goal mode keeps the task's existing sandbox and approval policy. It can still pause for user input, approval, or missing authority. Completing a goal requires real verification; passing tests alone is insufficient when they do not prove the requested behavior.

The bundled [runtime references](skills/goal-orchestrator/SKILL.md#select-the-runtime) carry source links and the date each was last checked. Current host tools and state must still be checked before each launch.

## Delegation Rules

The skill may spawn subagents only during an explicitly requested run. It delegates independent read-heavy work, tests, review, or isolated implementation, then waits and synthesizes the results.

Avoid multiple agents writing to the same checkout. Prefer one implementation owner or separate git worktrees. The main agent remains responsible for validating every result against the actual workspace.

## Contents

- `skills/goal-orchestrator/` — the shared skill, UI metadata, and bundled runtime, artifact, and verification references.
- `examples/goal-templates/` — feature, bug-fix, test, documentation, and refactor goal patterns.
- `examples/brief-templates/` — domain-specific brief prompts.
- `examples/subgoal-patterns/` — decomposition patterns for independent work.
- `scripts/generate_brief.py` — generate a draft metadata scaffold; Git state and actual verification still need discovery.
- `scripts/extract_goal.py` — extract canonical and legacy goal blocks.
- `scripts/benchmark_goals.py` — check goal structure, verification, and character limits.
- `scripts/validate_skills.py` — validate skill metadata and required sections.
- `hooks/`, `types/` — the Claude Code mod (see [below](#claude-code-mod)); `MOD_SPEC.md` is its spec.
- `scripts/gen_mod_fixtures.py` — write the mod's parity fixtures from the Python goal extractor.
- `scripts/check_mod_types.py` — fail on TypeScript errors in the mod.
- `GUIDE.md` — detailed authoring, lifecycle, delegation, and troubleshooting guidance.
- `evals/` — simulated runtime traces, Guided/Autonomous conversation exercises, and optional `claude plugin eval` cases; see [evaluation coverage](evals/README.md).

## Install and confirm discovery

Run these copy commands from `goal-orchestrator/` in this checkout. Copy the entire
skill directory so its `references/` and UI metadata travel with it.

| Host/install | Destination | Invoke and check discovery |
| --- | --- | --- |
| Codex personal | `~/.agents/skills/goal-orchestrator` | Skills UI or `/skills`; `$goal-orchestrator` |
| Codex project | `.agents/skills/goal-orchestrator` in the target repo | Same, from the target repo |
| Claude personal | `~/.claude/skills/goal-orchestrator` | Slash-command list; `/goal-orchestrator` |
| Claude project | `.claude/skills/goal-orchestrator` | Same, from the target repo |
| Claude plugin | `/plugin install goal-orchestrator@jstack` | `/goal-orchestrator:goal-orchestrator` |
| Kimi personal | `~/.agents/skills/goal-orchestrator` or `~/.kimi-code/skills/goal-orchestrator` | New session, `/skill:goal-orchestrator` |
| Kimi project | `.agents/skills/goal-orchestrator` or `.kimi-code/skills/goal-orchestrator` | Same, from the target repo |
| Muse Code | `~/.agents/skills/goal-orchestrator`, or `.agents/skills/goal-orchestrator` in a trusted repo | `muse skills list`; `/goal-orchestrator` |
| OpenCode | `~/.agents/skills/goal-orchestrator` or `.agents/skills/goal-orchestrator` | `@goal-orchestrator`; in `opencode run`, write "Use the goal-orchestrator skill" |
| Antigravity | `~/.agents/skills/goal-orchestrator` or `.agents/skills/goal-orchestrator` | `/goal-orchestrator` |
| Grok Build and Cursor | `~/.agents/skills/goal-orchestrator` (the one folder both read) | `/goal-orchestrator` |
| Copilot CLI | `~/.agents/skills/goal-orchestrator` or `.agents/skills/goal-orchestrator` | `/skills list`; `/goal-orchestrator` |
| Pi | `~/.agents/skills/goal-orchestrator` or `.agents/skills/goal-orchestrator` | `/skill:goal-orchestrator` |

One personal copy in `~/.agents/skills` serves every host above except Claude Code:

```sh
mkdir -p ~/.agents/skills
cp -R skills/goal-orchestrator ~/.agents/skills/
```

For a repository-scoped shared copy:

```sh
mkdir -p /path/to/repo/.agents/skills
cp -R skills/goal-orchestrator /path/to/repo/.agents/skills/
```

For Claude Code:

```sh
mkdir -p ~/.claude/skills
cp -R skills/goal-orchestrator ~/.claude/skills/
```

Existing Codex installations may use `$CODEX_HOME/skills` (normally
`~/.codex/skills`). Kimi's host-specific user directory follows `KIMI_CODE_HOME`.
Use one installed copy per scope to avoid version ambiguity. Check discovery after
copying; restart the host if changes do not appear. The local package check below
verifies a complete copy, but does not prove discovery or Goal activation in each app.

### Update an existing standalone copy

Updating this checkout does not update a previously copied skill. After syncing the desired source version, back up the installed `goal-orchestrator` directory outside any skill-discovery directory, then replace it with the entire `skills/goal-orchestrator` directory. Preserve any intentional local customizations in the backup before replacing them. Use the same installation scope and destination rather than creating a second copy.

For the personal shared destination, verify the copy from this package directory:

```sh
diff -qr skills/goal-orchestrator ~/.agents/skills/goal-orchestrator
```

No output with exit status 0 means the directories match. Check skill discovery on the next turn; restart the host if the update does not appear. This verifies installed files, not native Goal activation. Plugin installations use the host's marketplace/plugin update workflow instead of this standalone-copy procedure.

## Platform instructions

Load only the matching reference:

- [Codex](skills/goal-orchestrator/references/codex.md): native tool preflight, active-goal conflicts, current/new-task activation, budgets, and blocked-state rules.
- [Claude Code](skills/goal-orchestrator/references/claude-code.md): user-command handover, transcript evidence, replacement, hooks/trust, and textual stops.
- [Kimi Code](skills/goal-orchestrator/references/kimi.md): goal tools, the user's `/goal` commands, queues, prompt-mode outcomes, and skill discovery.
- [Muse Code](skills/goal-orchestrator/references/muse.md): goal tools, user commands, and workspace trust.
- [OpenCode](skills/goal-orchestrator/references/opencode.md): user-command handover and non-interactive runs.
- [Other agents](skills/goal-orchestrator/references/other-agents.md): Antigravity, Grok Build and Cursor, Copilot CLI, Pi, and any agent not listed.

Printing `/goal` is a handover; it never establishes an active goal. Keep the
requested destination and permission mode on every path. A model name never
selects the host's reference.

## Claude Code mod

The plugin also carries a mod for Claude Code: interactive pieces that appear
once `/goal-orchestrator:goal-orchestrator` runs in a session. Nothing shows
before that. Its tests and type check pass on Claude Code 2.1.349; the mod API is
marked early access and may change between releases.

- **Band above the prompt.** Route, draft or run (marked "inferred" until your
  own words state it), the handover state, and the latest draft's size and lint
  result. Its buttons: Inspector, Put /goal in prompt, Copy, Ask Claude to fix,
  Switch route, Authorize run, Hide. Click them, or press ctrl+x tab and then
  the number shown.
- **Goal Inspector pane.** A size bar, the sections, each verification check
  with its finding, and the goal text. Open it from the band or with
  `/goal-orchestrator-status`.
- **Status line** while the skill is active, a **toast** when a new draft has
  errors, and `/goal-orchestrator-handover`, which puts the latest draft in the
  prompt and copies it.

**A handover is not an active goal.** Buttons that would change what Claude
does only fill the prompt box; you read the text and press Enter. The mod
reports what it observed (a draft, a `/goal` you ran, a `/goal clear`) and never
says a goal is active. Claude Code shows that itself, as described in the
[Claude Code runtime reference](skills/goal-orchestrator/references/claude-code.md).

**Guard.** In `/config`, the goal-orchestrator "Draft-mode guard" row:

| Setting | Effect |
| --- | --- |
| `warn` (default) | The band warns when Claude starts a subagent, proposes a goal, or edits files in draft mode, and when it commits, pushes, opens a PR, publishes, or deploys in any mode |
| `deny` | As `warn`, and also refuses subagents and goal creation in draft mode. In run mode, you still approve each goal in Claude Code's dialog, unless your latest message was only a run order such as "run it now" |
| `off` | No warnings |

The mod never approves a tool call or changes the permission mode. Its lint
follows [verification records](skills/goal-orchestrator/references/verification.md):
missing sections, a body over 4,000 characters, and malformed `Command:`
records are errors; a missing or bare `evidence` is a warning. A goal that was cut
off, for example at a `**If blocked:**` heading, is also an error: the Inspector
shows the rejected line, and the mod does not put the shortened goal in the prompt
or copy it.

The mode changes to run only when your prompt opens with a plain order, such as "run
it now" or "define and run this goal". It prefers draft on purpose and misses some
real orders; **Authorize run** fills in one that works. "Stop", "wait for my
go-ahead", or "do not proceed" puts it back in draft.

To try a local copy in any project, start Claude Code there with the absolute
path to this folder; a relative path resolves against the folder you start in:

```sh
cd /path/to/your-project
claude --plugin-dir /path/to/jstack/goal-orchestrator
```

If the marketplace version is also installed, disable it while you test
(`/plugin disable goal-orchestrator@jstack`) so only one copy of the
skill loads. Edits under `hooks/` reload while the session runs. Run the mod's tests with
`claude plugin test ./goal-orchestrator` and check its types with
`python3 scripts/check_mod_types.py`; `claude plugin validate` alone exits 0 on
TypeScript errors. After changing an example goal or
`scripts/goal_parsing.py`, regenerate the parity fixtures with
`python3 scripts/gen_mod_fixtures.py`.

## Helper commands

Helpers use Python 3.10 or newer and the standard library. `generate_brief.py`
reads README/package metadata only (Python 3.11+ also reads `pyproject.toml`). Its
output labels itself a draft scaffold and includes provenance, unresolved
decisions, acceptance-to-evidence mapping, and iteration/stopping records.

```sh
python3 scripts/generate_brief.py /path/to/project --task "Implement password reset"
python3 scripts/extract_goal.py /path/to/goal.md
python3 scripts/extract_goal.py /path/to/kimi-history.md --runtime kimi
python3 scripts/benchmark_goals.py examples/goal-templates --mode template
python3 scripts/benchmark_goals.py /path/to/goal.md --mode readiness
```

Extraction preserves `raw_goal`, its source span and character count, and the
source excerpt around a rejected block. Unsupported formatting produces a
location diagnostic and nonzero exit. `--runtime` selects whose lifecycle commands to skip:
`codex` (default), `claude`, `kimi`, `muse`, `opencode`, `antigravity`, `grok`, or
`copilot`. Extraction does not launch or manage goals.

To run a check, declare it explicitly in a `Verification:` bullet:

```text
- Command: {"command": "python3 -m unittest discover -s tests", "cwd": ".", "expected_exit": 0, "evidence": "show the Ran N tests line and the final OK"}
- File: Inspect `setup.sh`; cite the relevant lines without running it.
- Manual: Compare the rendered page with the approved screenshot and record differences.
```

See the [record schema and verdicts](skills/goal-orchestrator/references/verification.md)
and [complete example](examples/verification-goal.md). All records are required.
Commands execute exactly as written, subject to current authorization. Relative
working directories resolve from the goal file, or from the explicit `--cwd`
base. The full source/command/directory plan is printed before execution.

```sh
# Preview only, exit 3 while executable/manual evidence is pending.
python3 scripts/benchmark_goals.py /path/to/goal.md --test-commands --cwd /path/to/project

# Run only explicit records after readiness checks pass.
python3 scripts/benchmark_goals.py /path/to/goal.md --test-commands --yes --cwd /path/to/project --timeout 30
```

Legacy prose extraction is retained as `legacy_command_suggestions` for migration.
It never supplies executable checks, even with `--yes`. Only a top-level bullet under
a standalone `Verification:` heading can be a record. A `Command:` bullet that is
nested, in another section or a code fence, or below a line that is neither a bullet
nor indented under one is an error, and nothing in that goal runs. Backticked file names and
prose such as "shows" or "passes" cannot authorize execution. Convert only intended
commands to records, preserving the command and working directory; mark inspections
and human criteria separately.

| Result | Exit | Meaning |
| --- | --- | --- |
| `STRUCTURE_ONLY` | 0 | Template lint passed; no commands ran |
| `READY` | 0 | Detected placeholders/decisions resolved; verification remains unrun |
| `PASS` | 0 | Explicit executable checks passed, no pending manual evidence |
| `FAIL` | 1 | Input, structure, readiness, or executable checks failed |
| `NO_GOALS` | 2 | Nothing to benchmark |
| `PENDING` / `MANUAL` | 3 | Executable or human evidence remains outstanding |
| `EMPTY_ALLOWED` | 0 | Empty input explicitly accepted with `--allow-empty` |

`--strict` aliases readiness mode. `--test-commands` always requires readiness and
cannot be combined with template mode. A nonzero expected status is accepted only
when declared; missing executables, timeout, and launch failures still fail. A
readiness or template success never proves goal completion. Human evidence is
recorded by the coordinator outside this helper; it is never silently dismissed.

## Validate Goal Orchestrator

Only the metadata/content validator needs PyYAML. Use an isolated environment;
these checks do not invoke paid models or launch native goals:

```sh
uv run --with pyyaml python scripts/validate_skills.py --check-content
bash scripts/smoke_test.sh
```

Alternatively, install `requirements-dev.txt` into a virtual environment. The smoke
suite uses `uv --with pyyaml` if the active Python lacks PyYAML. It checks unit
regressions, explicit execution and failure verdicts, template structure, lifecycle
filtering, and a standalone copy's bundled links.

[Behavioral acceptance cases](evals/README.md) cover simulated host decisions,
Guided/Autonomous conversation scenarios, and optional Claude model-backed evals. Local and simulated checks are separate from
host discovery, real launches in each host, and model success-rate evidence.
See [GUIDE.md](GUIDE.md) for workflow examples.
