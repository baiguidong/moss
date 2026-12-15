import { expect, test } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { asSessionId } from '../types/ids.js'
import { runWithSessionIdContext } from '../utils/sessionIdContext.js'
import { hookWakeState, HookWakeState } from './hookWake.js'

test('fast hooks share a cap, but a slow hook only resets its own command', () => {
  const state = new HookWakeState()
  const run = (command: string, elapsed = 10) => state.shouldWake('Stop', command, elapsed, 2)
  expect(run('a', 1999)).toBe(true)
  expect(run('b')).toBe(true)
  expect(run('a')).toBe(false)
  expect(run('a')).toBe(false)
  expect(run('b', 2000)).toBe(false)
  expect(run('b', 60000)).toBe(true)
  expect(run('a', 2000)).toBe(true)
  expect(run('a')).toBe(true)
  expect(run('b')).toBe(true)
  expect(state.shouldWake('SubagentStop', 'b', 5, 2)).toBe(false)
  expect(state.shouldWake('PostToolUse', 'c', 5, 2)).toBe(true)
  expect(state.shouldWake('Stop', 'a', 5, 0)).toBe(true)
  state.resetCounts()
  expect(run('b')).toBe(true)
})

test('desktop sessions count separately and deliver held output once on the next turn', async () => {
  const previous = process.env.CLAUDE_CODE_STOP_HOOK_BLOCK_CAP
  process.env.CLAUDE_CODE_STOP_HOOK_BLOCK_CAP = '2'
  try {
    await Promise.all(['first', 'second'].map(async name => {
      const runtime = { executionEnvironment: 'desktop' as const, hookWakes: new HookWakeState() }
      const session = asSessionId(randomUUID())
      const turn = (callback: () => void) => runWithSessionIdContext(
        session, undefined, callback, undefined, undefined, { ...runtime },
      )
      for (let n = 1; n <= 3; n++) {
        await Promise.resolve()
        turn(() => {
          const state = hookWakeState()
          const uuid = randomUUID()
          expect(state.register('Stop', 'a', 10, uuid, name)).toBe(n <= 2)
          if (n <= 2) {
            expect(state.beginTurn([{ type: 'user', uuid }])).toEqual({ active: true, held: [] })
          }
        })
      }
      turn(() => {
        const state = hookWakeState()
        const next = state.beginTurn([{ type: 'user', uuid: randomUUID() }])
        expect(next.active).toBe(false)
        expect(next.held.map(m => m.value)).toEqual([name])
        expect(state.beginTurn([]).held).toEqual([])
        expect(state.register('Stop', 'a', 1, randomUUID(), name)).toBe(true)
      })
    }))
  } finally {
    if (previous === undefined) delete process.env.CLAUDE_CODE_STOP_HOOK_BLOCK_CAP
    else process.env.CLAUDE_CODE_STOP_HOOK_BLOCK_CAP = previous
  }
})
