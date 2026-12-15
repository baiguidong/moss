import { expect, test } from 'bun:test'
import { onlyGoalTools, stopHookBlockLimit } from './stopHookLimit.js'

test('stop hook cap uses the integer environment setting, including disabled limits', () => {
  for (const raw of [undefined, '', ' ', 'abc', '.5', '1e-1']) {
    expect(stopHookBlockLimit(raw)).toBe(8)
  }
  expect(stopHookBlockLimit('2x')).toBe(2)
  expect(stopHookBlockLimit('1.5')).toBe(1)
  expect(stopHookBlockLimit('0.5')).toBe(0)
  expect(stopHookBlockLimit('0')).toBe(0)
  expect(stopHookBlockLimit('-1')).toBe(-1)
  expect(stopHookBlockLimit('1e1')).toBe(10)
  expect(stopHookBlockLimit('1_000')).toBe(1000)
  expect(stopHookBlockLimit('1e99')).toBe(Number.MAX_SAFE_INTEGER)
})

test('only goal bookkeeping preserves consecutive stop blocks across tools', () => {
  const goals = ['SetGoal', 'ProposeGoal', 'GetGoal', 'PauseGoal'].map(name => ({ name }))
  expect(onlyGoalTools(goals)).toBe(true)
  expect(onlyGoalTools([...goals, { name: 'Read' }])).toBe(false)
  expect(onlyGoalTools([])).toBe(false)
})
