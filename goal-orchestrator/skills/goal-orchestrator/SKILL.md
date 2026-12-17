---
name: goal-orchestrator
description: Turn broad requests into an execution-ready brief and a measurable goal with explicit verification. Use when the user asks to draft, refine, start, or run a goal whose outcome or verification still needs definition. Already precise tasks can use native /goal or an ordinary prompt directly.
---

# Goal Orchestrator

Prepare bounded work, then launch it with the host's native goal feature or, where there is none, do it in this session. What this agent can actually do decides how. The app picks the reference; the model's name decides nothing.

## 1. Ground the Request and Choose a Mode

Inspect the workspace, applicable instructions, implementation, and available goal state. Resolve facts locally before asking about intent, authority, or material tradeoffs. Preserve existing work.

### Choose how decisions are made

- **Guided (default):** Inspect first, then ask about unresolved decisions that materially affect architecture, product direction, scope, compatibility, or the finish line. Offer a recommendation and its tradeoff when evidence supports one. If the request is already defined well enough, proceed without an interview.
- **Autonomous (explicit preference):** Choose reasonable implementation defaults within the user's outcome and boundaries. Record consequential assumptions and why they fit the workspace. Ask only when missing information or authority prevents responsible progress; do not infer permission for a product-scope change or an external action from the route name.

Use the user's route preference from this conversation; otherwise use Guided. `Guided:` and `Autonomous:` are ordinary prompt labels, not slash commands; natural language such as "ask me about the architecture first" or "choose implementation details yourself" also selects the route. State the route and execution mode briefly with the brief; do not ask the user to pick one.

In Guided, ask a small batch of high-impact questions using the host's question interface or concise prose. Ask only what remains unresolved after inspection and prior conversation: user outcome, architectural direction, tradeoffs, compatibility, or decisive acceptance evidence. Do not force a fixed questionnaire. For an optional preference, allow a reasonable opportunity to answer, then proceed with a stated default; an unanswered required decision remains unresolved. Continue independent authorized work while waiting.

### Choose whether execution is authorized

The route controls decision-making; draft/run mode controls execution. Choosing Autonomous alone does not authorize implementation, goal creation, delegation, or a new task.

- **Draft mode (default):** Return a brief, suitability decision, and proposed goal. Skill selection alone does not authorize implementation, goal creation, or delegation.
- **Run mode (explicit only):** Use when the user asks to start, run, execute, or pursue this goal now. Existing authorization carries forward; do not ask again for the same work.
- **Supervised fallback:** When the goal is not verifiable, authorized, or bounded, propose a supervised path in draft mode; in explicit run mode do the authorized portion and stop at unresolved decisions.

Remain in draft mode when the current host is in Plan mode or otherwise forbids execution. Draft mode launches nothing on any host. If the host has no `/goal`, say the goal text still works as an ordinary prompt without the `/goal ` prefix.

A bare invocation or "help me define this" is Guided + draft, and "Autonomous: draft a goal" is still a draft. "Guided: resolve the architecture questions, then run it" is authority to run once the required decisions are settled.

Route changes preserve agreed decisions, scope, destination, budget, and prior execution authority. "Let's discuss storage before continuing" switches to Guided for that decision and holds dependent work; it does not pause or edit a native goal. "Choose the remaining details yourself" switches to Autonomous but does not launch a draft. "Those decisions are settled; run autonomously from here" also authorizes execution. If the goal is already active, continue it instead of creating a replacement, and change its objective or state only when the user asks.

### Select the runtime

Load only the reference for the app you are running in:

| Host | Reference | Usual launch path |
| --- | --- | --- |
| Codex | [Codex](references/codex.md) | 1 |
| Kimi Code | [Kimi Code](references/kimi.md) | 1 |
| Muse Code | [Muse Code](references/muse.md) | 1 |
| Claude Code | [Claude Code](references/claude-code.md) | 2 |
| OpenCode | [OpenCode](references/opencode.md) | 2 |
| Any other agent | [Other agents](references/other-agents.md) | By capability |

[Pick the launch path](#pick-the-launch-path) defines the paths. The tools and commands present in this session override the table.

## 2. Build the Brief

Capture the five fields that guide execution:

```text
Outcome: [specific observable result]
Context: [workspace, current behavior, sources and provenance]
Output: [artifacts or user-facing result]
Boundaries: [scope, compatibility, authority, non-goals]
Verification: [each acceptance criterion mapped to decisive evidence]
```

Record workspace/ref, source dates, assumptions, unresolved decisions, and an iteration policy when they affect the work. Use the [brief and evidence record](references/artifacts.md) when a run spans multiple attempts.

Record consequential decisions with their rationale and whether the user selected them or the agent assumed them. Update the brief and proposed goal when answers change the approach; keep settled decisions settled.

Treat commits, pushes, pull requests, deployment, credential use, purchases, destructive actions, and external messages as separate authority unless included in the user's request. A goal does not broaden permissions.

## 3. Decide Whether the Task Is Goal-Shaped

Require a **verifiable**, **safe and authorized**, and **bounded** result. State the decision and decisive evidence in one line. Keep unresolved human choices visible; do not weaken success criteria to make a goal appear ready.

If the outcome and checks are already precise, don't rewrite them: use the goal as it is, with native `/goal` where there is one.

## 4. Draft the Native Goal

Use plain headings and bullet lists. Blank lines and wrapped objectives are allowed. Keep the complete body within 4,000 characters, with supporting context in the brief.

```text
/goal <specific observable outcome>

Done when:
- <acceptance criterion>

Constraints:
- <scope, authority, compatibility, or non-goal boundary>

Verification:
- Command: {"command": "<exact command>", "cwd": "<working directory>", "expected_exit": 0, "evidence": "<what the output must show>"}
- Manual: <observation or review criterion and the evidence to show>

If blocked:
- <report attempts, remaining work, and what would unblock progress>
```

Each Command record's `evidence` names what the output must show: the summary line, printed value, exit code, or file content to quote. A bare "stdout", "output", or "passes" is not evidence.

Use [verification records](references/verification.md) to distinguish commands from files to inspect and human checks. Omit inapplicable bullets and replace placeholders. Prose criteria remain valid for native goals; the optional helper executes only explicit Command records.

Show actual output, artifacts, or observations for each acceptance criterion; some hosts judge completion only from the conversation. A green suite cannot prove behavior it does not cover.

Budgets and stop controls are in the host's reference. A budget limit or unsuccessful stop must not become a completion claim.

## 5. Preflight and Launch

The current task is the default destination. A new task requires an explicit request and the destination's own launch checks; if this host cannot create one, return a copy-ready prompt or ask instead of switching destinations. If already in the destination task, launch there; do not create another task.

### Pick the launch path

These rules come before any steps in a host reference. In explicit run mode:

- **Look first.** If goal tools aren't listed and the host has a tool search, search for them. If any tool can read the goal state, read it before you choose a path. If this task has an unfinished goal, preserve it, stop, and report the conflict. An unfinished goal in a parent task doesn't block a new task the user asked for.
- **Respect a refusal.** If the user says to go ahead without a native goal, use path 3 on any host, even where you could create one, and don't create or change a goal.

Then use the first path that fits. Tools the host refuses for this session, such as in a subagent or an unsaved session, count as missing.

1. **You can call goal tools that read, create, and complete a goal.** Having only some of them isn't enough, unless your host's reference makes an exception. Create the goal from the whole approved body, with its criteria and verification, without the `/goal ` prefix. Read it back, then do the work under it. Report it active only after the read-back matches. If creation fails or the read-back differs, report that state; do not switch paths to hide it.
2. **Only the user can start a goal, by typing `/goal`.** Hand over the exact text and stop. Use path 3 instead when nobody can type it (a non-interactive run such as `claude -p` or `opencode run`, or you are a subagent).
3. **There is no native goal.** Do the authorized work in this session from the brief. Say once, up front and in the launch record, that there is no native goal, so nothing continues the work after this session stops. Track the criteria with the host's to-do tool if it has one, and verify every one as in section 7. Never say a goal was created, is active, or was completed: report the result of the work.

No path adds permissions or authority. After launch, handover, or starting path 3, report a launch record with the goal text and:

- Runtime, launch path, and available goal capabilities.
- Workspace: path, branch/ref, commit, and relevant dirty-tree boundaries.
- Destination: current task, real new-task identifier, or user handover.
- Goal state: verified active with matching objective, pending, failed, not launched, or no native goal; include the observation that establishes it.
- Budget: requested native budget, textual stop condition, or none; state whether it was actually applied.

Never equate a displayed goal, created task, subagent, or proposed command with an active native Goal.

## 6. Execute and Coordinate Work

Keep one main agent responsible. Delegate only during an explicit run when independent work materially helps and the host permits it. Give each subagent the objective, context, boundaries, verification, and return format. Isolate concurrent writers. Wait for required results and verify each against the workspace before synthesizing the outcome.

After each meaningful attempt, record what changed, decisive evidence, remaining uncertainty, the next useful experiment, and what would unblock progress. Change the approach when evidence warrants it; do not repeat an unchanged failing action or loosen the finish line.

## 7. Verify, Complete, or Block

Re-run the relevant verification, inspect its output, check the requested behavior and artifacts, and review the final diff and authority boundaries. Map every acceptance criterion to its evidence. Template lint and readiness are not completion evidence; pending manual checks remain pending until their results are observed.

Under a native goal, follow that host's completion and blocked-state rules; they differ between hosts. On path 3, report which criteria passed, failed, or remain, with the evidence. Before an unsuccessful stop, report the attempts and evidence, unfinished criteria, blocker, preserved workspace/artifacts, and concrete next step using the [stopping record](references/artifacts.md#unsuccessful-stop). Do not clear, replace, or restart a goal without the user's direction.
