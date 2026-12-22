# jstack

A Claude Code **plugin marketplace** for Goal Orchestrator, a skill that turns
broad requests into measurable, verified goals, and Blown Away, a skill that
keeps improving a working visual build until its look is genuinely impressive.
Add the marketplace once, then install either plugin globally or per-repo.

**Supported hosts:** Claude Code and Codex.

Goal Orchestrator and Blown Away also work as standalone skills in Kimi Code, Muse Code,
OpenCode, Google Antigravity, Grok Build and Cursor, GitHub Copilot CLI, Pi, and
other agents that load skills. Goal Orchestrator was tested live in Codex, Claude Code, Kimi Code,
Muse Code, and OpenCode, in non-interactive runs on one small bug fix; support for
the rest comes from their docs. See
[hosts and launch paths](goal-orchestrator/README.md#hosts-and-launch-paths).
Blown Away uses the same standalone skill folders; see
[install and confirm discovery](blown-away/README.md#install-and-confirm-discovery).

## Plugins

| Plugin | What it is for | Skills | Start here |
|---|---|---|---|
| `goal-orchestrator` | Define measurable goals through Guided or Autonomous decisions, with explicit launch and verified completion. | `goal-orchestrator` | [README](goal-orchestrator/README.md) · [Usage guide](goal-orchestrator/GUIDE.md) |
| `blown-away` | Keep improving a working game, 3D scene, or visual build through repeated passes until its look is genuinely impressive in its intended style. | `blown-away` | [README](blown-away/README.md) |

## Using Goal Orchestrator

Choose how decisions are made, then say whether to draft or run:

- **Guided (default):** Inspect the project, then discuss consequential unresolved architecture, product, and acceptance decisions. Skip questions already answered by the workspace or conversation.
- **Autonomous:** Let the agent choose implementation details within your boundaries and record consequential assumptions. Required decisions and missing authority still need input.

In Codex:

```text
$goal-orchestrator Guided: Inspect this feature request and ask about architecture and direction before drafting a goal.
```

```text
$goal-orchestrator Autonomous: Define and run this goal using the existing architecture. Preserve public APIs; do not commit, push, or deploy.
```

The labels are ordinary prompt conventions. Bare invocation defaults to **Guided + draft**; choosing Autonomous alone does not authorize execution. Say "Run the proposed goal now" to launch in the current task, or explicitly request a new task. Switch with "Let's discuss this decision before continuing" or "Those decisions are settled; run autonomously from here." Existing decisions, scope, and active Goals carry forward.

See the [usage walkthrough](goal-orchestrator/GUIDE.md#how-to-use-the-skill-in-codex) for commands, follow-up questions, budgets, route switching, and verification. [Invocation names](goal-orchestrator/README.md#install-and-confirm-discovery) and native launch controls differ by host.

## Using Blown Away

Use Blown Away after a first version already runs (a game, a 3D scene, a visual demo, a restyle or repaint) and you want the visuals pushed much further.

In Codex:

```text
$blown-away Keep the current style. Budget: 4 passes. Don't settle until the look is genuinely impressive.
```

See the [Blown Away README](blown-away/README.md) for the loop, budget rules, and host install paths.

## Install via the marketplace

In Claude Code:

```text
# 1. Add this marketplace (once per machine)
/plugin marketplace add jayozer/jstack

# 2. Browse and install interactively...
/plugin

# ...or install a plugin directly
/plugin install goal-orchestrator@jstack
/plugin install blown-away@jstack
```

Equivalent non-interactive CLI:

```bash
claude plugin marketplace add jayozer/jstack
claude plugin install goal-orchestrator@jstack
claude plugin install blown-away@jstack
```

### Choosing where it installs

When installing through the `/plugin` menu you pick a **scope**:

- **User** — available in every project on your machine (a good default).
- **Project** — recorded in the repo's `.claude/settings.json` and committed, so
  teammates who trust the workspace get prompted to install it too.
- **Local** — recorded in `.claude/settings.local.json` (gitignored); a personal,
  repo-scoped choice that is not shared.

To wire it into *another repo* for your whole team, install it at **Project**
scope from inside that repo, then commit the resulting `.claude/settings.json`.

### Update / remove

```text
/plugin marketplace update jstack   # pull the latest version
/plugin uninstall goal-orchestrator@jstack
/plugin uninstall blown-away@jstack
```

See the [Goal Orchestrator installation and validation guide](goal-orchestrator/README.md#install-and-confirm-discovery)
and the [Blown Away installation guide](blown-away/README.md#install-and-confirm-discovery)
for complete-copy commands and host discovery checks. These are distinct from
launching a native goal; a displayed command is only a handover.

## Manual install (no marketplace)

You can also copy a skill folder into your skills dir:

```bash
cp -R goal-orchestrator/skills/goal-orchestrator ~/.claude/skills/
cp -R blown-away/skills/blown-away ~/.claude/skills/
```

For Codex, copy a skill folder into `~/.agents/skills` for a personal install.
`$CODEX_HOME/skills` (normally `~/.codex/skills`) is also supported. For a
repo-scoped install, use a `.agents/skills` directory in the project. Confirm
installation with the Skills UI, `/skills`, or a `$skill-name` mention; restart
only if an update does not appear automatically.

The same `~/.agents/skills` copy is the shared personal destination for Kimi Code,
Muse Code, OpenCode, Antigravity, Grok Build, Cursor, Copilot CLI, and Pi.

## How the repo is organized

```text
.claude-plugin/
  marketplace.json          # lists the plugins + where they live

goal-orchestrator/          # the goal plugin
  .claude-plugin/
    plugin.json             # plugin manifest (name, version, metadata)
  skills/goal-orchestrator/
    SKILL.md                # the skill; auto-discovered
    references/             # per-host launch steps, brief and verification rules
  hooks/                    # the Claude Code mod: goal panel and guard
  scripts/  examples/       # optional helpers and templates
  evals/    tests/          # checks

blown-away/                 # the visual-iteration plugin
  .claude-plugin/
    plugin.json             # plugin manifest (name, version, metadata)
  skills/blown-away/
    SKILL.md                # the skill; auto-discovered
    agents/openai.yaml      # Codex UI metadata
  scripts/  tests/          # checks
```

## Validate before publishing

```bash
claude plugin validate .                       # marketplace.json
claude plugin validate ./goal-orchestrator     # the goal plugin
claude plugin validate ./blown-away            # the visual plugin
```

`.github/workflows/ci.yml` runs the unit tests, content validation, smoke suite, and manifest validation on every push and pull request.

## License

jstack is open source under the [MIT License](LICENSE).
