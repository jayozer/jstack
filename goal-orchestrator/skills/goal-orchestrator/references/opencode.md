# OpenCode runtime

Read this only in OpenCode. Last checked: 2026-12-16. OpenCode 2.5.1 listed no goal tool in live `opencode run` sessions, which drafted a goal and did a one-line fix on path 3. The `/goal` commands come from the [v2.2.1 release notes](https://github.com/anomalyco/opencode/releases/tag/v2.2.1) and were not run.

## Launch

- **The user is at the terminal or desktop app:** launch path 2. Hand over the exact `/goal` block and stop, with state "not launched: user command required".
- **`opencode run`, a subagent, or the user says to go ahead without a goal:** launch path 3. Do the work from the brief and say in the final message that there is no native goal.

A later version may list goal tools. Read their schemas, and use path 1 only if they can read, create, and complete a goal and the user hasn't declined one.

## User controls

| Command | Effect |
| --- | --- |
| `/goal <objective>` | Keep the session working until a reviewer confirms the objective is met |
| `/goal pause`, `/goal resume` | Pause or resume it |
| `/goal clear` | Remove it |

The reviewer decides completion, so show the output that proves each criterion. If the user may already have a goal, ask before offering another; the release notes don't say what a second `/goal` does to the first.

## Discovery

Invoke `@goal-orchestrator`. In `opencode run`, 2.5.1 passed that mention on as plain text and the skill did not load, so write "Use the goal-orchestrator skill" instead. OpenCode reads `.opencode/skills`, `.claude/skills`, and `.agents/skills` in the project, and `~/.config/opencode/skills`, `~/.claude/skills`, and `~/.agents/skills`. Keep one copy: when two share a name, the source with higher precedence is loaded. See [OpenCode skills](https://opencode.ai/docs/skills).
