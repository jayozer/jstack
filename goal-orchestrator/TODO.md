# TODO

## Confirm the evidence wording with the paid eval

SKILL.md section 4, `references/verification.md`, and
`examples/verification-goal.md` now say that a Command record's `evidence` names
what the output must show (2.3.0). No model has been run against the new wording.
Still to do, from `goal-orchestrator/`:

```bash
claude plugin eval . --tag draft-mode --ablation with-without --scaffold --judge-model sonnet --max-cost-usd 12
```

`verification-names-evidence` should pass on cases 11 to 15 in the with-plugin
arm, and case 15 should move from about 0.84 toward 1.00. Baseline scores should
not change.

## Run the launch paths in real hosts

2.4.0 picks a launch path by what the agent can do. The wording and the new trace
cases have hand-written traces only. Still to do, with authorized model runs:

- a full goal launch in Kimi Code and Muse Code, noting Muse's argument names;
- `claude -p` and `opencode run` working from the brief without claiming a goal;
- the handover in OpenCode;
- the paid eval's launch cases, whose prompts now say the session is interactive.
