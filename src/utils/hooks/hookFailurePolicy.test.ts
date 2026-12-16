import { describe, expect, test } from 'bun:test'
import { HookCommandSchema } from '../../schemas/hooks.js'
import { applyOutsideHookFailurePolicy, shouldBlockHookFailure } from '../hooks.js'

describe('hook failure policy', () => {
  test('outside hooks retain explicit refusals and parent cancellation', () => {
    const hook = { type: 'command', onFailure: 'block' }
    const failure = { command: 'fixture', succeeded: false, blocked: false, output: 'Hook cancelled' }
    expect(applyOutsideHookFailurePolicy(failure, hook, AbortSignal.abort())).toBe(failure)
    expect(applyOutsideHookFailurePolicy(failure, hook)).toMatchObject({
      blocked: true, output: 'timed out; blocking because onFailure is "block"',
    })
    const denied = { ...failure, blocked: true, output: 'not ready' }
    expect(applyOutsideHookFailurePolicy(denied, hook)).toBe(denied)
    expect(applyOutsideHookFailurePolicy(failure, { ...hook, onFailure: 'continue' })).toBe(failure)
  })

  for (const type of ['command', 'http']) {
    test(`${type} accepts continue and the existing ignore spelling`, () => {
      for (const onFailure of ['continue', 'ignore'] as const) {
        const hook = HookCommandSchema().parse({
          type, onFailure, command: 'true', url: 'http://localhost',
        })
        expect(hook.onFailure).toBe(onFailure)
        expect(shouldBlockHookFailure(hook, 'non_blocking_error')).toBe(false)
        expect(shouldBlockHookFailure(hook, 'cancelled')).toBe(false)
      }
    })

    test(`${type} timeout blocks only when configured and the parent is active`, () => {
      const parent = new AbortController()
      const hook = { type, onFailure: 'block' as const }
      expect(shouldBlockHookFailure(hook, 'cancelled', parent.signal)).toBe(true)
      expect(shouldBlockHookFailure(hook, 'cancelled')).toBe(true)
      expect(shouldBlockHookFailure({ type }, 'cancelled', parent.signal)).toBe(false)
      parent.abort()
      expect(shouldBlockHookFailure(hook, 'cancelled', parent.signal)).toBe(false)
    })
  }

  test('accepts onFailure on command hooks', () => {
    const parsed = HookCommandSchema().safeParse({
      type: 'command',
      command: 'echo hook',
      onFailure: 'block',
    })
    expect(parsed.success).toBe(true)
    if (parsed.success) expect(parsed.data.onFailure).toBe('block')
  })

  test('blocks only configured non-blocking failures', () => {
    expect(
      shouldBlockHookFailure(
        { type: 'command', onFailure: 'block' },
        'non_blocking_error',
      ),
    ).toBe(true)
    expect(
      shouldBlockHookFailure(
        { type: 'command', onFailure: 'ignore' },
        'non_blocking_error',
      ),
    ).toBe(false)
    expect(
      shouldBlockHookFailure(
        { type: 'command', onFailure: 'block' },
        'success',
      ),
    ).toBe(false)
    expect(
      shouldBlockHookFailure(
        { type: 'command', onFailure: 'block' },
        'blocking',
      ),
    ).toBe(false)
  })
})
