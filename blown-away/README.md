# Blown Away

**Keep improving a working game, 3D scene, or visual build until its look is genuinely impressive in its intended style.**

Use this after a first version already runs and you want the visuals pushed much further. It works for photoreal, pixel art, 8-bit, stylized, or any other named style. It does not start a build from nothing.

Works in Codex, Claude Code, Kimi Code, Muse Code, OpenCode, Google Antigravity, Grok Build and Cursor, GitHub Copilot CLI, and Pi, and in other agents that load skills.

## What Blown Away does

The skill runs a capture, plan, improve, and compare loop:

- decide the target style before the first pass, and keep that style unless you ask for a change;
- agree a budget, save the best version so far, and revert a pass that makes the look worse;
- capture the same views each pass and keep only changes that clearly improve the look;
- stop when you say you are blown away, two passes in a row show no visible improvement, or the budget is reached.

It works on a branch, keeps gameplay and performance working, and does not merge, deploy, publish, or buy assets without your OK.

## Install and confirm discovery

Run these copy commands from `blown-away/` in this checkout. Copy the entire skill directory so its UI metadata travels with it.

| Host/install | Destination | Invoke and check discovery |
| --- | --- | --- |
| Codex personal | `~/.agents/skills/blown-away` | Skills UI or `/skills`; `$blown-away` |
| Codex project | `.agents/skills/blown-away` in the target repo | Same, from the target repo |
| Claude personal | `~/.claude/skills/blown-away` | Slash-command list; `/blown-away` |
| Claude project | `.claude/skills/blown-away` | Same, from the target repo |
| Claude plugin | `/plugin install blown-away@jstack` | `/blown-away:blown-away` |
| Kimi personal | `~/.agents/skills/blown-away` or `~/.kimi-code/skills/blown-away` | New session, `/skill:blown-away` |
| Kimi project | `.agents/skills/blown-away` or `.kimi-code/skills/blown-away` | Same, from the target repo |
| Muse Code | `~/.agents/skills/blown-away`, or `.agents/skills/blown-away` in a trusted repo | `muse skills list`; `/blown-away` |
| OpenCode | `~/.agents/skills/blown-away` or `.agents/skills/blown-away` | `@blown-away`; in `opencode run`, write "Use the blown-away skill" |
| Antigravity | `~/.agents/skills/blown-away` or `.agents/skills/blown-away` | `/blown-away` |
| Grok Build and Cursor | `~/.agents/skills/blown-away` (the one folder both read) | `/blown-away` |
| Copilot CLI | `~/.agents/skills/blown-away` or `.agents/skills/blown-away` | `/skills list`; `/blown-away` |
| Pi | `~/.agents/skills/blown-away` or `.agents/skills/blown-away` | `/skill:blown-away` |

One personal copy in `~/.agents/skills` serves every host above except Claude Code:

```sh
mkdir -p ~/.agents/skills
cp -R skills/blown-away ~/.agents/skills/
```

For a repository-scoped shared copy:

```sh
mkdir -p /path/to/repo/.agents/skills
cp -R skills/blown-away /path/to/repo/.agents/skills/
```

For Claude Code:

```sh
mkdir -p ~/.claude/skills
cp -R skills/blown-away ~/.claude/skills/
```

Existing Codex installations may use `$CODEX_HOME/skills` (normally `~/.codex/skills`). Kimi's host-specific user directory follows `KIMI_CODE_HOME`. Use one installed copy per scope to avoid version ambiguity. Check discovery after copying; restart the host if changes do not appear.

jstack publishes a Claude Code marketplace. Codex and the other hosts load a standalone skill copy, the same way Goal Orchestrator is installed on those hosts.

### Update an existing standalone copy

Updating this checkout does not update a previously copied skill. After syncing the desired source version, back up the installed `blown-away` directory outside any skill-discovery directory, then replace it with the entire `skills/blown-away` directory.

For the personal shared destination, verify the copy from this package directory:

```sh
diff -qr skills/blown-away ~/.agents/skills/blown-away
```

No output with exit status 0 means the directories match. Plugin installations use the host's marketplace/plugin update workflow instead of this standalone-copy procedure.

## How to use it

After a first version runs:

```text
Use $blown-away. Keep the current style. Budget: 4 passes. Don't settle until the look is genuinely impressive.
```

In Claude Code with the marketplace plugin installed, invoke `/blown-away:blown-away`. Other hosts use the invocation names in the table above.

## Validate Blown Away

Only the metadata/content validator needs PyYAML:

```sh
uv run --with pyyaml python scripts/validate_skills.py --check-content
bash scripts/smoke_test.sh
```

These checks confirm skill structure and a complete standalone copy. They do not prove discovery in each app.
