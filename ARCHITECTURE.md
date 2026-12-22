# jstack Architecture

jstack is a Claude Code plugin marketplace with two plugins, Goal Orchestrator and
Blown Away. The skills inside them also work on their own in other coding agents.

```text
.claude-plugin/marketplace.json      lists the plugins
        |
        +-- goal-orchestrator/           the goal plugin
        |       |
        |       +-- skills/goal-orchestrator/    shared skill + per-host references (every agent)
        |       +-- hooks/                       goal panel and guard (Claude Code only)
        |       +-- scripts/, examples/          optional helpers (full checkout only)
        |       +-- evals/, tests/               checks
        |
        +-- blown-away/                  the visual-iteration plugin
                |
                +-- skills/blown-away/           shared skill + Codex UI metadata (every agent)
                +-- scripts/, tests/             checks
```

## Goal Orchestrator

**Purpose:** Turn a broad request into an execution-ready brief and a measurable native goal, launched only on explicit request and verified to completion.

**Decision routes:** Guided is the default: inspect the workspace, then resolve consequential unanswered architecture, product, and acceptance decisions with the user. Autonomous delegates implementation choices within the agreed boundaries and records consequential assumptions. Both preserve settled decisions; missing required information or authority still needs input.

**Execution modes:** Draft/run is separate from the decision route. Bare invocation uses Guided + draft; selecting Autonomous alone remains draft. Explicit run authority permits native launch after required decisions and host preflight are resolved. Switching routes preserves scope, destination, budgets, and any active Goal rather than creating a replacement.

**Goal block:** Four sections — Done when, Constraints, Verification, If blocked — drafted by default and launched only when the user explicitly asks.

**Execution:** The shared skill selects the current host and loads only its bundled [reference](goal-orchestrator/skills/goal-orchestrator/SKILL.md#select-the-runtime). For an explicit run, the agent's capabilities pick the [launch path](goal-orchestrator/skills/goal-orchestrator/SKILL.md#pick-the-launch-path): create the goal with callable goal tools, hand over `/goal` text only the user can type, or, with no native goal, do the authorized work from the brief. A matching post-launch state is required to claim activation. Sandbox and approval policy stay unchanged.

**Helper scripts and examples:** `extract_goal.py`, `benchmark_goals.py`, `generate_brief.py`, and `goal_parsing.py`, plus the example templates, live at the plugin level, not inside the skill directory.

Standalone copies include the entry skill, UI metadata, and all linked runtime,
brief, and verification references. Optional repository helpers require the full
checkout. Their structure/readiness results are separate from execution: only
explicit JSON command records run, and manual evidence remains outstanding until
reviewed. Failed checks cannot become successful completion evidence.

See the [Goal Orchestrator README](goal-orchestrator/README.md) and [usage guide](goal-orchestrator/GUIDE.md#how-to-use-the-skill-in-codex) for prompts, follow-up questions, and operational rules.

## Blown Away

**Purpose:** After a first version of a game, 3D scene, or visual build already runs, keep improving the look through repeated capture, plan, improve, and compare passes until it is genuinely impressive in its intended style.

**Target style:** A named style from the user wins. An existing clear style is kept unless the user asks for a change. Otherwise the loop aims for photorealism and detail. Every pass is judged against that target.

**Loop:** Baseline captures, a short plan, optional parallel work, verification against the same views, a style checklist, and a checkpoint of the best version so far. The loop stops when the user is blown away, two passes show no visible improvement, or the agreed budget is reached.

**Standalone copies** include `SKILL.md` and `agents/openai.yaml`. The skill itself needs nothing installed.

See the [Blown Away README](blown-away/README.md) for install paths on every supported host.

## Installation scopes

Plugins can be installed at three scopes:

1. **User scope:** Available in every project on the machine (a good default)
   - Marketplace installs are cached under `~/.claude/plugins/cache/<marketplace>/<plugin>/<version>/`
   - `~/.claude/skills/` is the manual-copy location only, not where a marketplace install lands
   
2. **Project scope:** Recorded in repo's `.claude/settings.json`, committed to git
   - Teammates prompted to install when they trust the workspace
   
3. **Local scope:** Recorded in `.claude/settings.local.json` (gitignored)
   - Personal, repo-scoped choice not shared with team

Other agents load a copy of `goal-orchestrator/skills/goal-orchestrator/` or
`blown-away/skills/blown-away/`; see
[Goal Orchestrator install and confirm discovery](goal-orchestrator/README.md#install-and-confirm-discovery)
and [Blown Away install and confirm discovery](blown-away/README.md#install-and-confirm-discovery).

## Platform adaptation

- Goal Orchestrator keeps one shared planning skill and bundled references for Codex, Claude Code, Kimi Code, Muse Code, OpenCode, and other agents.
- Each reference defines invocation, capability checks, launch/status/stop controls, delegation, and recovery for that host.
- Without callable goal tools, the agent hands over the goal text or, when no one can start a goal, works from the brief and says so. Codex's blocked-turn rule, Claude's transcript evaluator, and Kimi's queued goals stay in their respective references.
- Blown Away keeps one shared skill. Hosts discover it from the same skill folders Goal Orchestrator uses. Codex reads `agents/openai.yaml` for the Skills UI.

## Dependencies

- The skills themselves need nothing installed.
- Goal Orchestrator's helper scripts and tests need Python 3.10 or newer and use only the standard
  library, except `validate_skills.py`, which needs `PyYAML` (`requirements-dev.txt`).
- Blown Away's validator also needs `PyYAML` (`blown-away/requirements-dev.txt`).
- No API keys are required.

## Validation

`.github/workflows/ci.yml` runs every check. To validate the manifests locally:

```bash
claude plugin validate .
claude plugin validate ./goal-orchestrator
claude plugin validate ./blown-away
```
