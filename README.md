# jstack

A Claude Code **plugin marketplace** for Goal Orchestrator, a skill that turns
broad requests into measurable, verified goals. Add the marketplace once, then
install the plugin globally or per-repo.

**Supported hosts:** Claude Code and Codex.

Goal Orchestrator also works as a standalone skill in Kimi Code, Muse Code,
OpenCode, Google Antigravity, Grok Build and Cursor, GitHub Copilot CLI, Pi, and
other agents that load skills. It was tested live in Codex, Claude Code, Kimi Code,
Muse Code, and OpenCode, in non-interactive runs on one small bug fix; support for
the rest comes from their docs. See
[hosts and launch paths](goal-orchestrator/README.md#hosts-and-launch-paths).

## Plugin

| Plugin | What it is for | Skills | Start here |
|---|---|---|---|
| `goal-orchestrator` | Define measurable goals through Guided or Autonomous decisions, with explicit launch and verified completion. | `goal-orchestrator` | [README](goal-orchestrator/README.md) · [Usage guide](goal-orchestrator/GUIDE.md) |

The `yt-automation-kit` and `video-understanding-kit` plugins were removed. Their
last version is in the git history at commit `47cd746`.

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

## Install via the marketplace (recommended)

In Claude Code:

```text
# 1. Add this marketplace (once per machine)
/plugin marketplace add jayozer/jstack

# 2. Browse and install interactively...
/plugin

# ...or install it directly
/plugin install goal-orchestrator@jstack
```

Equivalent non-interactive CLI:

```bash
claude plugin marketplace add jayozer/jstack
claude plugin install goal-orchestrator@jstack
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
```

### Migrating from `jay-marketplace`

This marketplace was renamed from `jay-marketplace` to `jstack`. Installed plugins
are recorded under the old name, so remove the old marketplace (this also
uninstalls its plugins and deletes their saved options), add the new one, then
reinstall Goal Orchestrator:

```text
/plugin marketplace remove jay-marketplace
/plugin marketplace add jayozer/jstack
/plugin install goal-orchestrator@jstack
```

If a repo's committed `.claude/settings.json` names `jay-marketplace`, reinstall
at Project scope from inside that repo and commit the updated file.

### Migrating from `agent-workflow-kit`

The goal orchestration plugin was renamed to match its only skill. It was only
ever published under the old marketplace name, so follow the
[`jay-marketplace` steps](#migrating-from-jay-marketplace) above; they remove
`agent-workflow-kit` and install `goal-orchestrator` in its place.

Invocation depends on the host. In Codex the mention is unchanged:
`$goal-orchestrator`. In Claude Code, plugin skills are namespaced by plugin
name, so the marketplace command changed from
`/agent-workflow-kit:goal-orchestrator` to `/goal-orchestrator:goal-orchestrator`.
A manual copy into `~/.claude/skills/` is `/goal-orchestrator`. For a
Project-scope installation, reinstall at that scope and commit the resulting
`.claude/settings.json` update.

| Goal Orchestrator installation | Invocation |
| --- | --- |
| Codex personal or project skill | `$goal-orchestrator` |
| Claude Code personal/project copy | `/goal-orchestrator` |
| Claude Code marketplace plugin | `/goal-orchestrator:goal-orchestrator` |
| Kimi Code or Pi standalone skill | `/skill:goal-orchestrator` |
| OpenCode standalone skill | `@goal-orchestrator`; in `opencode run`, write "Use the goal-orchestrator skill" |
| Muse Code, Antigravity, Grok Build, Cursor, or Copilot CLI standalone skill | `/goal-orchestrator` |

See the [Goal Orchestrator installation and validation guide](goal-orchestrator/README.md#install-and-confirm-discovery)
for complete-copy commands and host discovery checks. These are distinct from
launching a native goal; a displayed command is only a handover.

## Manual install (no marketplace)

You can also copy the skill folder into your skills dir:

```bash
cp -R goal-orchestrator/skills/goal-orchestrator ~/.claude/skills/
```

For Codex, copy a skill folder into `~/.agents/skills` for a personal install.
`$CODEX_HOME/skills` (normally `~/.codex/skills`) is also supported. For a
repo-scoped install, use a `.agents/skills` directory in the project. Confirm
installation with the Skills UI, `/skills`, or a `$skill-name` mention; restart
only if an update does not appear automatically.

## How the repo is organized

```text
.claude-plugin/
  marketplace.json          # lists the plugin + where it lives

goal-orchestrator/          # the plugin
  .claude-plugin/
    plugin.json             # plugin manifest (name, version, metadata)
  skills/goal-orchestrator/
    SKILL.md                # the skill; auto-discovered
    references/             # per-host launch steps, brief and verification rules
  hooks/                    # the Claude Code mod: goal panel and guard
  scripts/  examples/       # optional helpers and templates
  evals/    tests/          # checks

reviews/                    # past reviews of Goal Orchestrator
```

## Validate before publishing

```bash
claude plugin validate .                       # marketplace.json
claude plugin validate ./goal-orchestrator     # the plugin
```

`.github/workflows/ci.yml` runs the unit tests, content validation, smoke suite, and manifest validation on every push and pull request.
