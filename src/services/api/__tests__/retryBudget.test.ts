import { expect, test } from 'bun:test'
import { APIError, APIUserAbortError } from '@anthropic-ai/sdk'
import { RetryBudget, RetryBudgetExceededError } from '../retryBudget'
import { withRetry, getRetryDelay } from '../withRetry'
import { returnValue } from '../../../utils/generators'
import { runWithSessionIdContext } from '../../../utils/sessionIdContext'
import { asSessionId } from '../../../types/ids'

const failure = (status = 503, after = '0') => APIError.generate(status, { error: { message: 'fixture failure' } }, undefined, new Headers({ 'retry-after': after }))
const defaults = { model: 'fixture', querySource: 'sdk' as const, thinkingConfig: { type: 'disabled' as const } }
test('one logical request shares attempt and monotonic wait accounting across retry loops', async () => {
  let now = 0
  const budget = new RetryBudget({ maxAttempts: 2, maxWaitMs: 100 }, () => now)
  budget.acquireAttempt(); const start = budget.now(); now = 70; budget.recordWait(start)
  expect(budget.snapshot().remainingWaitMs).toBe(30)
  expect(() => budget.checkWait(31)).toThrow(RetryBudgetExceededError)
  let calls = 0
  const run = () => returnValue(withRetry(async () => ({} as any), async () => ++calls, { ...defaults, retryBudget: budget }))
  expect(await run()).toBe(1)
  await expect(run()).rejects.toMatchObject({ originalError: { reason: 'attempts' } })
  expect(calls).toBe(1)
})
test('long Retry-After ends immediately instead of sleeping or retrying earlier than requested', async () => {
  let attempts = 0
  await expect(returnValue(withRetry(async () => ({} as any), async () => { attempts++; throw failure(429, '121') }, defaults)))
    .rejects.toMatchObject({ originalError: { name: 'RetryBudgetExceededError', reason: 'wait' } })
  expect(attempts).toBe(1)
  const date = new Date(Date.now() + 300_000).toUTCString()
  expect(getRetryDelay(1, date)).toBeGreaterThan(298_000)
  expect(getRetryDelay(1, '-1')).toBeGreaterThanOrEqual(500)
})
test('short Retry-After values cannot defeat exponential backoff', () => {
  for (const header of ['0', '0.125', 'invalid', 'Thu, 01 Jan 1970 00:00:00 GMT', null]) {
    expect(getRetryDelay(1, header, 32000, () => 0)).toBe(500)
    expect(getRetryDelay(2, header, 32000, () => 0.5)).toBe(1125)
    expect(getRetryDelay(20, header, 32000, () => 0)).toBe(32000)
  }
  expect(getRetryDelay(1, '1.5', 32000, () => 0)).toBe(1500)
  expect(getRetryDelay(2, '60', 32000, () => 0.5)).toBe(67500)
})
test('explicit capacity refusals stop before retry, overload recovery or fallback', async () => {
  for (const unattended of [false, true]) {
    for (const status of [429, 529]) {
      const type = status === 529 ? 'overloaded_error' : 'rate_limit_error'
      const error = APIError.generate(status, { error: { type, message: 'fixture' } },
        undefined, new Headers({ 'x-should-retry': 'false', 'retry-after': '0' }))
      const budget = new RetryBudget({ unattended })
      await runWithSessionIdContext(asSessionId('fixture'), null, async () => {
        const generator = withRetry(async () => ({} as any), async () => { throw error }, {
          ...defaults, retryBudget: budget, fallbackModel: 'backup', initialConsecutive529Errors: 2,
        })
        await expect(generator.next()).rejects.toMatchObject({ originalError: error })
      }, undefined, undefined, { executionEnvironment: 'desktop', unattended })
      expect(budget.snapshot()).toMatchObject({ attempts: 1, waitedMs: 0 })
    }
  }
})
test('unattended persistent retry remains bounded and reports its actual attempts and allowance', async () => {
  const budget = new RetryBudget({ unattended: true, maxAttempts: 3 })
  let attempts = 0; const events: any[] = []
  await runWithSessionIdContext(asSessionId('fixture'), null, async () => {
    const generator = withRetry(async () => ({} as any), async () => { attempts++; throw failure(429) }, { ...defaults, maxRetries: 0, retryBudget: budget })
    await expect((async () => { for await (const event of generator) events.push(event) })()).rejects.toMatchObject({ originalError: { reason: 'attempts' } })
  }, undefined, undefined, { executionEnvironment: 'desktop', unattended: true })
  expect(attempts).toBe(3)
  expect(events).toHaveLength(2)
  expect(budget.snapshot().maxWaitMs).toBe(600_000)
})
test('retry events contain bounded wait facts and cancellation prevents the next attempt', async () => {
  const controller = new AbortController(); let attempts = 0
  const generator = withRetry(async () => ({} as any), async () => { attempts++; throw failure(503, '1') }, { ...defaults, signal: controller.signal })
  const event = await generator.next()
  expect((event.value as any).retryBudget).toMatchObject({ attempts: 1, maxWaitMs: 120_000, waitedMs: 0 })
  controller.abort()
  await expect(generator.next()).rejects.toBeInstanceOf(APIUserAbortError)
  expect(attempts).toBe(1)
})
test('thinking compatibility retry consumes the same hard attempt limit', async () => {
  let attempts = 0
  const error = APIError.generate(400, { error: { message: 'thinking is not supported for this model' } }, undefined, new Headers())
  await expect(returnValue(withRetry(async () => ({} as any), async () => { attempts++; throw error }, {
    ...defaults, thinkingConfig: { type: 'adaptive' }, thinkingFallback: {}, retryBudget: new RetryBudget({ maxAttempts: 1 }),
  }))).rejects.toMatchObject({ originalError: { reason: 'attempts' } })
  expect(attempts).toBe(1)
})
