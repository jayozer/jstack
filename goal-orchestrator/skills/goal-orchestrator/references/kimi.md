# Kimi Code runtime

Read this only in Kimi Code, including when Kimi K3 is selected. Kimi Chat and a Kimi model in another app do not imply Kimi Code controls. Goal tools last checked: 2026-12-16 in the tool definitions of the installed Kimi Code 2.8.0; in a live `kimi -p` run, the agent inspected, created, read back, and completed a goal for a one-line fix. Budgets, `replace`, and the blocked state were not tested. Everything else last checked: 2026-09-10 against the official pages below.

## Launch with the goal tools

Kimi Code gives its main agent goal tools, so use launch path 1, unless the user declined a native goal (path 3):

| Tool | Arguments | Use |
| --- | --- | --- |
| `GetGoal` | none | Inspect state before creating, and read it back after |
| `CreateGoal` | `objective`, optional `completionCriterion`, `replace` | Create the goal |
| `SetGoalBudget` | `value`, `unit` (`turns`, `tokens`, `milliseconds`, `seconds`, `minutes`, `hours`) | Only for a limit the user clearly stated |
| `UpdateGoal` | `status`: `active`, `complete`, or `blocked` | Change state |

1. Call `GetGoal`. `CreateGoal` fails if a goal exists, so preserve an unfinished one and report the conflict. Pass `replace: true` only when the user explicitly wants to abandon the current goal.
2. Call `CreateGoal` with the whole approved body, without the `/goal ` prefix, as `objective` (at most 4,000 characters).
3. Call `GetGoal` again. Report the goal active only if the objective, and any budget the user asked for, match.

`UpdateGoal` statuses:

- `complete`: only when every criterion has evidence.
- `blocked`: only after the same blocker repeats for at least 3 consecutive goal turns, or at once when the objective is impossible, unsafe, or contradictory.
- `active`: resumes a paused or blocked goal, when the user asks.

Subagents are refused these tools. A subagent with run authority works from its brief (path 3) and leaves goal state to the main agent.

## Fallback: the user's command

If the tools aren't listed and the user can type, return the complete command as a handover with state "not launched: user command required". In a `kimi -p` run nobody can type it, so work from the brief (path 3). Request `/goal status` only if current state is unknown. A requested new Codex task requires another host; return a copy-ready prompt instead of pretending to create it.

| Command | Effect |
| --- | --- |
| `/goal <objective>` | Start work toward the objective |
| `/goal` or `/goal status` | Inspect goal state and progress |
| `/goal pause` | Retain and pause current work |
| `/goal resume` | Continue a paused or blocked goal |
| `/goal cancel` | Remove the current goal |
| `/goal replace <objective>` | Explicitly replace the saved objective |
| `/goal next <objective>` | Queue work; starts immediately if no goal is active |
| `/goal next manage` | Manage queued goals in the TUI |

The lowercase first word selects a lifecycle command. Use `/goal -- <objective>` when that word belongs to the objective. The parser's `--runtime kimi` excludes these forms from goal extraction; it is not a queue editor. Only creation works in prompt mode; management commands are TUI controls. Prompt-mode exits distinguish completion (`0`), blocking (`3`), and pausing (`6`). See [Kimi slash commands](https://www.kimi.com/code/docs/en/kimi-code-cli/reference/slash-commands.html).

For an explicitly requested headless handover, put the exact creation block in `goal.md` and provide `kimi -p "$(cat ./goal.md)"`. Do not inline goal text containing backticks in a double-quoted shell command. Running a CLI is additional model execution; printing this instruction is not activation evidence.

## Stops, evidence, and queues

Apply a limit with `SetGoalBudget` when the user stated one, or put it in the objective for a user command; do not invent a `/goal` stop-limit flag. Interruption, session restoration, and runtime errors can pause work. A blocked, paused, or over-budget result is unfinished work, even if a local test passed.

Queued objectives are hidden from the working agent until the current goal completes. Paused, canceled, or blocked goals do not advance the queue. Never use `next` merely to store a draft: without an active goal it runs immediately. Keep permissions unchanged. See [Kimi Goals](https://www.kimi.com/code/docs/en/kimi-code-cli/guides/goals.html).

## Discovery and delegation

Copy the complete skill folder into `~/.agents/skills` or `.agents/skills`. Host-specific locations are `~/.kimi-code/skills` (or `$KIMI_CODE_HOME/skills`) and `.kimi-code/skills`. Invoke `/skill:goal-orchestrator` and check the command list in a new session. See [Kimi skills](https://www.kimi.com/code/docs/en/kimi-code-cli/customization/skills.html).

Use the available `Agent` tool for authorized independent work; inspect its schema and profile allowlist. Its `prompt` must include a self-contained task and its `description` should identify the work. Do not turn on swarm mode or change models as a side effect of choosing this skill. Collect required final handoffs, inspect artifacts and verification results, then report the main goal's evidence separately. See [Kimi tools](https://www.kimi.com/code/docs/en/kimi-code-cli/reference/tools.html) and [agent configuration](https://www.kimi.com/code/docs/en/kimi-code-cli/customization/agents.html).
