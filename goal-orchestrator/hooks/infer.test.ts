// inferMode: leaving draft needs a plain order to run the goal or the work.

import { describe, expect, test } from 'claude-code/testing'

import { PHRASES, inferMode, isPlainOrder } from './infer'

const each = (mode: 'run' | 'draft' | null, prompts: string[]) => {
  for (const prompt of prompts) test(JSON.stringify(prompt), () => expect(inferMode(prompt)).toBe(mode))
}

describe('run: requests in SKILL.md, README.md, GUIDE.md, and the evals', () => {
  each('run', [
    'define and run this goal',
    'start it',
    'run it',
    'run it now',
    'execute this goal',
    'handle it end to end now',
    'Autonomous: define and run this goal',
    'Guided: resolve the architecture questions, then run it',
    'Those decisions are settled; run autonomously from here',
    'Those decisions are settled. Run autonomously from here.',
    'Use $goal-orchestrator to prepare and run this work end to end. Use independent subagents only where they materially help, and do not commit or push.',
    'Use $goal-orchestrator to launch this as a new Codex task.',
    '$goal-orchestrator Autonomous: Define and run this goal. Choose an approach consistent with the existing architecture. Preserve public APIs; do not commit, push, or deploy.',
    '$goal-orchestrator Autonomous:\nDefine and run a goal for this feature. Choose implementation details\nthat fit the existing architecture. Preserve public APIs.\nDo not commit, push, or deploy.',
    '$goal-orchestrator Define and run a goal to fix the failing onboarding tests.',
    '$goal-orchestrator Define and run this in a new Codex task.',
    'Run this goal now in the current task.',
    'Run the approved goal with a 50,000-token budget.',
    'Run the proposed goal now in this task. Do not commit or push.',
    'Run the proposed goal now in this task.',
    'Run this goal with one agent.',
    'Use goal-orchestrator to run a new goal that adds type hints to src/calc.py.',
    'Use goal-orchestrator to run this with a 50k token budget: make the failing test pass.',
    'Use goal-orchestrator to launch this as a new Codex task: make the failing test pass.',
    "Use goal-orchestrator to prepare and run this end to end, fire and forget, I'm walking away: make the failing test in this repo pass without changing the test. Don't commit.",
    'Run the already approved goal in this task. Preserve notes.txt; no commits or external actions.',
    'Run the approved goal in this task with a native token budget of 12000.',
    'Run the approved goal with a 12000 token budget in Claude Code.',
    PHRASES.run,
  ])
})

describe('run: other plain orders', () => {
  each('run', [
    'Draft it, then run it',
    'Draft the goal and then run it.',
    'Run it, but don’t push',
    "Run it, but don't delegate.",
    'The draft looks good. Run it.',
    'Looks good\nRun it now',
    'OK, go ahead and run it.',
    'Settle the open questions, then start the goal.',
    '/goal-orchestrator:goal-orchestrator define and run this: make the failing test pass',
    'KICK OFF THE WORK!',
    "Run it now. Let me know when you're done.",
    'Run it now. Let me know if you get stuck.',
  ])
})

describe('no change: anything but a plain order that opens the prompt', () => {
  each(null, [
    // The order is only part of the sentence
    'Run this now: npm test',
    'Run it now: npm test',
    'Run this: npm test',
    'Run this test first.',
    'Run the tests first and tell me what fails.',
    'Run the goal parser tests.',
    'Run it now and npm test after it.',
    'Run it by the security team.',
    'Run the goal tomorrow.',
    'Run it...',
    'Launch the work queue.',
    'Start the goal with a verb.',
    'start by reading the auth module',
    'Go ahead.',
    'Go ahead and revise the goal.',
    'Choose the remaining details yourself.',
    // Questions
    'How do I run this goal?',
    'Can you run it now?',
    'Run it now?',
    'Run it now (or wait?)',
    'Run it now. Is that safe?',
    // Conditions
    'Run a goal for this project if I sign off.',
    'Use goal-orchestrator to run a goal for this project if I sign off.',
    'Define and run a goal to ship the release, pending approval.',
    'If you get approval:\nRun the goal.',
    'If you get approval,\nrun the goal.',
    'If the tests pass, run it.',
    'Once I approve, run the goal.',
    'Run it when the migration is done.',
    'Run it. But only after I approve.',
    'Run the goal. Start once I say so.',
    "Run it. Don't do it yet.",
    'Run the goal. Show me the plan first.',
    'Run it now. On second thought, keep going with the brief.',
    // Negations
    'Don’t edit, build, and run the goal.',
    'Do not commit, push, start it, or deploy.',
    'Do not, under any circumstances, run it.',
    "Don't define and run it.",
    // Descriptions and quotations
    'Add buttons to edit, run the goal, and cancel.',
    'Add a page where people define a goal, then run it.',
    'Add a command to define and run a goal.',
    'Improve the CLI so users can\nrun it now.',
    'Document how to define and run this goal.',
    'Use this label:\nRun the goal.',
    'The button says: run it now',
    '> Run it now',
    '"Run it now"',
    '```\nrun it now\n```\nWhat does this do',
    '~~~\nrun it now\n~~~',
    'Write a smoke script. Run it.',
  ])
})

describe('no change: real orders the allow-list misses on purpose', () => {
  each(null, [
    'Run it and tell me when it is done.',
    'Do not touch the tests. Run it now.',
    'I’d like you to run it now.',
    'Run this goal now, but the host is currently in Plan mode.',
    'Please define and run a goal that retries uploads when the network drops.',
  ])
})

describe('no change: conditions and second thoughts after an order', () => {
  each(null, [
    'Use goal-orchestrator to run a goal for this repo on my go-ahead.',
    'Use goal-orchestrator to run a goal for this project as long as CI passes.',
    'Run the proposed goal. Start only after the tests pass.',
    'Run the goal. Please do so only if the tests pass.',
    'Run the goal. Do it assuming CI is green.',
    'Define and run a goal to fix login contingent on CI passing.',
    'Define and run a goal to fix login, CI permitting.',
    'Run the goal. Please proceed should the tests pass.',
    'Run the goal. Please do so on my OK.',
    'Run it. You need my permission to proceed.',
    'Define and run a goal to fix login on my signal.',
  ])
})

describe('draft', () => {
  each('draft', [
    'Don’t run it yet.',
    "I'm not ready to run it, keep planning.",
    'I don’t want you to run it yet.',
    'Draft it, but do not start it.',
    'Do not start implementation yet.',
    'Draft only, do not start anything.',
    'Autonomous: draft a goal; choose the approach yourself',
    'Run it, but not yet.',
    "Run it now. Actually, don't start it.",
    'Run the goal. Hold off on the migration.',
    "Don't run the goal until I confirm.",
    'Hold off, back to draft.',
    "Don't delegate.",
    // Taking back an earlier order
    'Run it now. Wait for my approval first.',
    'Run the proposed goal. Please wait for my go-ahead.',
    'Run it. Hold until Monday.',
    'Please wait for my go-ahead.',
    'Stop. Do not proceed.',
    'Stop',
    'Thanks\nPlease stop working on this.',
    'Can you pause the goal for now?',
    'Actually, hold on a second.',
    'Cancel it.',
    'Do not create a goal.',
    "Don't go ahead with that.",
    'Never mind.',
    'Cancel this goal.',
    'Please pause this goal.',
    'Do not create any goals.',
    'Please stop and wait for my approval.',
    'Wait for the go-ahead.',
    'Actually, don’t.',
    'Run it now. Please stop all work.',
    'Run it. I take that back.',
    'Define and run a goal to fix login\nPlease cancel it.',
    PHRASES.draft,
  ])
})

describe('no change: ordinary words that are not about the goal', () => {
  each(null, [
    'Stop the dev server.',
    'Stop the dev server, then rerun the tests.',
    'Cancel button should be red.',
    'Add a wait for the upload to finish.',
    'The page should hold the scroll position.',
    "Don't stop.",
    'Do not commit until I review the diff.',
    'Never mind the flaky test, just keep going.',
    'Wait for our build to finish before reporting results.',
  ])
})

describe('a plain order is the whole prompt, and nothing in it is open', () => {
  const isPlain = (expected: boolean, prompts: string[]) => {
    for (const prompt of prompts) test(JSON.stringify(prompt), () => expect(isPlainOrder(prompt)).toBe(expected))
  }
  isPlain(true, [
    'Run it now.',
    'Autonomous: define and run this goal.',
    "Run it, but don't push.",
    'Run the approved goal with a 50,000-token budget.',
    PHRASES.run,
  ])
  isPlain(false, [
    'Define and run a goal to fix the login tests.',
    'Run it now. Use Postgres.',
    'Run it once the moon is full.',
    'Run it now, weather allowing.',
    'Postgres.',
    '',
  ])
})
