# OpenCode runtime

Read this only in OpenCode. Last checked: 2026-12-16. OpenCode 2.5.1 listed no goal tool in a live session. The `/goal` commands come from the [v2.2.1 release notes](https://github.com/anomalyco/opencode/releases/tag/v2.2.1) and were not run.

## Launch

- **The user is at the terminal or desktop app:** launch path 2. Hand over the exact `/goal` block and stop, with state "not launched: user command required".
- **`opencode run`, a subagent, or the user says to go ahead without a goal:** launch path 3. Do the work from the brief and say there is no native goal.

If a goal tool is listed in a later version, read its schema and use path 1.

## User controls

| Command | Effect |
| --- | --- |
| `/goal <objective>` | Keep the session working until a reviewer confirms the objective is met |
| `/goal pause`, `/goal resume` | Pause or resume it |
| `/goal clear` | Remove it |

The reviewer decides completion, so show the output that proves each criterion. If the user may already have a goal, ask before offering another; the release notes don't say what a second `/goal` does to the first.

## Discovery

Invoke `@goal-orchestrator`. OpenCode reads `.opencode/skills`, `.claude/skills`, and `.agents/skills` in the project, and `~/.config/opencode/skills`, `~/.claude/skills`, and `~/.agents/skills`. Keep one copy: when two share a name, the source with higher precedence is loaded. See [OpenCode skills](https://opencode.ai/docs/skills).
