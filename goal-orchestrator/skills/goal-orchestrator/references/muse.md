# Muse Code runtime

Read this only in Muse Code. Last checked: 2026-12-16 against Muse Code 1.5.0 and the official pages linked below. In a live `muse exec` run, the agent inspected, created, read back, and completed a goal for a one-line fix. Longer goals, limits, and the blocked state were not tested.

## Launch

Muse Code lists `get_goal`, `create_goal`, and `update_goal`, shown as `muse.get_goal` and so on. When all three are available, use launch path 1, unless the user declined a native goal (path 3):

1. Read each tool's current schema before calling it. Don't assume Codex's or Kimi's argument names.
2. Inspect state with `get_goal`. Preserve an unfinished goal and report the conflict.
3. Create the goal from the whole approved body, without the `/goal ` prefix. Pass a limit only if the schema has one and the user asked for it.
4. Read it back with `get_goal`. Report it active only if the objective matches.
5. Mark it complete with `update_goal` only when every criterion has evidence. In 1.5.0, `report_progress` at 100 percent also completes the goal, so stay below 100 until then. For a blocked state, follow the schema's own rule.

If the tools aren't available, hand over the `/goal` text (path 2). If nobody can type it, as in `muse exec` or a subagent, work from the brief (path 3).

## User controls

| Command | Effect |
| --- | --- |
| `/goal <objective>` | Set the session goal |
| `/goal` | Show it |
| `/goal edit <objective>` | Revise it |
| `/goal pause`, `/goal resume` | Pause or resume it |
| `/goal clear` | Drop it |

Leave these to the user. Esc pauses an unfinished goal, and `/goal resume` restarts it. The runtime queues a follow-up turn while work remains, and asks for `report_progress` after about 10 steps without one; answer with evidence, not a completion claim. See [interactive use](https://dev.meta.ai/docs/muse-code/interactive).

## Discovery and permissions

Invoke `/goal-orchestrator`; `muse skills list` shows whether it was found. Personal copies go in `~/.agents/skills`, project copies in `.agents/skills`. See [skills](https://dev.meta.ai/docs/muse-code/extending).

Project skills, AGENTS.md, and project MCP servers load only in a trusted workspace. If they are missing, say so and let the user decide whether to trust it (`--trust-workspace`). Don't change trust, approvals, or the sandbox to make a run work.
