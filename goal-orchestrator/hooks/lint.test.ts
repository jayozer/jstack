import { describe, expect, test } from 'claude-code/testing'

import { EDGE_FIXTURES, GOAL_FIXTURES } from './fixtures.generated'
import { goalCommandKind, inferRoute, isGoalFile, isOrchestratorSkill, separateAuthority } from './infer'
import { findGoalBlocks, lintGoal } from './lint'

const goal = (verification: string[], objective = 'Fix password-reset token expiration.') =>
  [
    `/goal ${objective}`,
    '',
    'Done when:',
    '- Expired tokens are rejected and valid tokens still work.',
    '',
    'Constraints:',
    '- Do not add dependencies, commit, push, or deploy.',
    '',
    'Verification:',
    ...verification.map(line => `- ${line}`),
    '',
    'If blocked:',
    '- Report attempts and what would unblock progress.',
  ].join('\n')

const lintOne = (text: string) => {
  const blocks = findGoalBlocks(text)
  expect(blocks).toHaveLength(1)
  return lintGoal(blocks[0]!)
}

const messages = (text: string) => lintOne(text).findings.map(f => `${f.severity}: ${f.message}`)

describe('parity with scripts/goal_parsing.py', () => {
  for (const fixture of GOAL_FIXTURES) {
    test(`${fixture.source}: same blocks, same counts, no errors`, () => {
      const blocks = findGoalBlocks(fixture.text)
      expect(blocks.map(block => block.chars)).toEqual(fixture.counts)
      expect(blocks.map(block => block.diagnostics)).toEqual(fixture.diagnostics)
      for (const block of blocks) {
        expect(lintGoal(block).findings.filter(f => f.severity === 'error')).toEqual([])
      }
    })
  }

  for (const fixture of EDGE_FIXTURES) {
    test(`${fixture.source}: same counts and diagnostics; lost text is an error`, () => {
      const blocks = findGoalBlocks(fixture.text)
      expect(blocks.map(block => block.chars)).toEqual(fixture.counts)
      expect(blocks.map(block => block.diagnostics)).toEqual(fixture.diagnostics)
      for (const block of blocks) {
        const errors = lintGoal(block).findings.filter(f => f.severity === 'error').map(f => f.message)
        for (const diagnostic of block.diagnostics) expect(errors).toContain(diagnostic)
      }
    })
  }
})

describe('block finder', () => {
  test('lifecycle forms are not goals', () => {
    const prose = ['Run `/goal clear` and retry.', '/goal', '/goal clear', '/goal stop', '/goal cancel now'].join('\n')
    expect(findGoalBlocks(prose)).toEqual([])
  })

  test('a fenced block ends at the fence', () => {
    const text = ['Here is the goal:', '', '```text', goal(['Manual: check it']), '```', '', 'Want me to start it?'].join('\n')
    const [block] = findGoalBlocks(text)
    expect(block?.raw.endsWith('- Report attempts and what would unblock progress.')).toBe(true)
  })

  test('counts code points as Python does', () => {
    const [block] = findGoalBlocks(goal(['Manual: check it'], 'Ship the 🚀 launch page.'))
    expect(block?.chars).toBe([...(block?.raw ?? '')].length)
  })
})

describe('lint rules', () => {
  test('a filled-in skill template has no findings', () => {
    const lint = lintOne(
      goal([
        'Command: {"command": "pytest -q", "cwd": ".", "expected_exit": 0, "evidence": "show the test summary"}',
        'Manual: Compare the page with the approved screenshot and record differences.',
      ]),
    )
    expect(lint.findings).toEqual([])
    expect(lint.checks.map(check => [check.kind, check.severity])).toEqual([
      ['command', 'ok'],
      ['manual', 'ok'],
    ])
  })

  test('a record without evidence is a warning, not an error', () => {
    const lint = lintOne(goal(['Command: {"command": "pytest -q tests/auth", "cwd": ".", "expected_exit": 0}']))
    expect(lint.errors).toBe(0)
    expect(lint.warnings).toBe(1)
  })

  test('over 4,000 characters is an error', () => {
    const text = goal(['Manual: check it'], 'x'.repeat(4100))
    const chars = findGoalBlocks(text)[0]?.chars ?? 0
    expect(chars > 4000).toBe(true)
    expect(messages(text)).toContain(`error: ${chars.toLocaleString('en-US')} characters; the limit is 4,000`)
  })

  test('missing sections are errors; a missing If blocked is a note', () => {
    const found = messages('/goal Do the thing.\n\nDone when:\n- It is done.')
    expect(found).toContain('error: missing Constraints:')
    expect(found).toContain('error: missing Verification:')
    expect(found).toContain('note: no If blocked: section (optional)')
  })

  test('Command record errors', () => {
    expect(messages(goal(['Command: {"command": "npm test", "cwd": "", "evidence": "the summary"}']))).toContain(
      'error: cwd must be a nonempty string',
    )
    expect(messages(goal(['Command: `{"command": "npm test", "cwd": "."}`']))).toContain(
      'error: Command record is wrapped in backticks; write the JSON bare',
    )
    expect(messages(goal(['Command: {"command": "npm test", "cwd": ".", "cwd": "src", "evidence": "x"}']))).toContain(
      'error: duplicate field cwd',
    )
    expect(messages(goal(['Command: {"command": "npm test", "cwd": ".", "timeout": 5, "evidence": "x"}']))).toContain(
      'error: unknown field timeout',
    )
    expect(messages(goal(['Command: {"command": "npm test", "cwd": ".", "expected_exit": 300, "evidence": "x"}']))).toContain(
      'error: expected_exit must be an integer from 0 to 255',
    )
    expect(messages(goal(['Command: {"command": "npm test", "cwd": ".", "evidence": ""}']))).toContain(
      'error: evidence must be a nonempty string',
    )
    // Python's json module rejects both of these too.
    expect(messages(goal(['Command: {"command": "npm test", "cwd": ".", "expected_exit": 0.0, "evidence": "x"}']))).toContain(
      'error: expected_exit must be an integer from 0 to 255',
    )
    expect(messages(goal(['Command:\u00a0{"command": "npm test", "cwd": ".", "evidence": "x"}']))).toContain(
      'error: Command record is not single-line JSON',
    )
  })

  test('bare evidence and placeholders are warnings', () => {
    expect(messages(goal(['Command: {"command": "npm run lint", "cwd": ".", "evidence": "stdout"}']))).toEqual([
      'warning: evidence "stdout" does not say what output proves the check',
    ])
    expect(messages(goal(['Command: {"command": "[TEST COMMAND]", "cwd": ".", "evidence": "the summary"}']))).toEqual([
      'warning: placeholder [TEST COMMAND] left in the command',
    ])
  })
})

describe('inference', () => {
  test('route', () => {
    expect(inferRoute('Autonomous: define and run this goal')).toBe('autonomous')
    expect(inferRoute('Those decisions are settled; run autonomously from here.')).toBe('autonomous')
    expect(inferRoute("Let's discuss storage before continuing.")).toBe('guided')
    expect(inferRoute('Guided: resolve the architecture questions, then run it')).toBe('guided')
    expect(inferRoute('Fix the login bug')).toBeNull()
  })

  test('separate authority', () => {
    expect(separateAuthority('git status')).toBeNull()
    expect(separateAuthority('npm test')).toBeNull()
    expect(separateAuthority('git -C repo commit -m "x"')).toBe('commit')
    expect(separateAuthority('git push -u origin main')).toBe('push')
    expect(separateAuthority('gh pr create --fill')).toBe('open a pull request')
    expect(separateAuthority('npm run deploy')).toBe('deploy')
  })

  test('names', () => {
    expect(isOrchestratorSkill('goal-orchestrator:goal-orchestrator')).toBe(true)
    expect(isOrchestratorSkill('goal-orchestrator')).toBe(true)
    expect(isOrchestratorSkill('commit')).toBe(false)
    expect(isGoalFile('/work/app/goal.md')).toBe(true)
    expect(isGoalFile('/work/app/goals.md')).toBe(false)
    expect(goalCommandKind('')).toBe('status')
    expect(goalCommandKind('clear')).toBe('clear')
    expect(goalCommandKind('reset')).toBe('clear')
    expect(goalCommandKind('all tests pass')).toBe('set')
  })
})
