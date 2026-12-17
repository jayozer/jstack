# Other agents

Read this in any agent without its own reference. Last checked: 2026-12-16. Everything in the table comes from the docs linked in it; none of it was tested here.

## If your agent isn't in the table

Look at what this session offers, then use [the launch paths](../SKILL.md#pick-the-launch-path):

1. Are there tools that read, create, and update a goal? Search deferred tools too. Read their schemas and use path 1.
2. Does the host document a `/goal` command, and can the user type it here? Use path 2. Don't assume the command exists because another agent has it.
3. Otherwise use path 3.

Never invent a tool, command, or limit. Say which path you took and what you saw.

## Agents checked in the docs

| Agent | Usual path | Goal commands | Skill folders |
| --- | --- | --- | --- |
| Google Antigravity (replaced Gemini CLI) | 2 | [`/goal <objective>`](https://antigravity.google/docs/commands/goal/) | [`.agents/skills`, `~/.agents/skills`, `~/.gemini/config/skills`](https://antigravity.google/docs/skills/) |
| Grok Build, in the terminal | 2 | [`/goal <objective>`, `/goal` or `/goal status`, `/goal pause`, `/goal resume`](https://docs.grok.com/build/modes-and-commands) | [`.grok/skills`, `~/.grok/skills`, `~/.agents/skills`](https://cursor.com/docs/skills) |
| Cursor (Grok Build's Agents Window) | By capability | None confirmed; the commands above are the terminal's | [`.agents/skills`, `.cursor/skills`, `~/.agents/skills`, `~/.cursor/skills`](https://cursor.com/docs/skills) |
| GitHub Copilot CLI | 2 | [`/goal [OBJECTIVE]`, `/goal on`, `/goal off`](https://docs.github.com/en/copilot/reference/copilot-cli-reference/cli-command-reference) | `.github/skills`, `.agents/skills`, `.claude/skills`, `~/.copilot/skills`, `~/.agents/skills` (same page) |
| Pi | 3 | None built in; an extension may add goal tools | [`.agents/skills`, `~/.agents/skills`](https://docs.pi.dev/latest/skills) |

Invoke the skill as `/goal-orchestrator` in Antigravity, Cursor, and Copilot CLI. Grok Build's terminal also lists skills as slash commands. In Pi use `/skill:goal-orchestrator`.

## What differs

- **Antigravity:** goal mode covers the current request and has no iteration cap. A new goal cancels the old one, so ask first if one is running. The user stops a goal by telling the agent to stop.
- **Grok Build:** a goal can't be removed; pausing is how the user stops it. It pauses itself after several stalled rounds. `~/.agents/skills` is the only folder both the terminal and the Agents Window read.
- **Copilot CLI:** `/goal` is the same command as `/autopilot`, which changes how the agent continues. Say so in the handover, and never turn it on for the user. `--max-ai-credits N` after the objective caps spend; reaching the cap pauses the work, which is not completion.
- **Pi:** nothing continues the work after the session, so say so and work from the brief.
