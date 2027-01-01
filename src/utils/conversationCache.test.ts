import { expect, test } from 'bun:test'
import { type CachedReply, cachedReply, confirmCacheChange, needsModelWarning, needsEffortWarning } from './conversationCache.js'

const now = Date.now()
const reply = (model = 'claude-sonnet-4-6', age = 0): CachedReply => ({
  type: 'assistant', timestamp: new Date(now - age).toISOString(), message: { model },
})

test('the last successful reply determines the model until confirmed or replaced', () => {
  const previous = reply()
  const cached = cachedReply([previous, reply('<synthetic>'), { ...reply(), isApiErrorMessage: true }], now)
  expect(cached).toBe(previous)
  expect(needsModelWarning(cached, 'claude-sonnet-4-6')).toBe(false)
  expect(needsModelWarning(cached, 'claude-haiku-4-5')).toBe(true)
  confirmCacheChange(cached)
  expect(needsModelWarning(cached, 'claude-haiku-4-5')).toBe(false)
  expect(needsModelWarning(cachedReply([previous, reply()], now), 'claude-haiku-4-5')).toBe(true)
})

test('empty, compacted and expired histories do not trigger a cache warning', () => {
  expect(cachedReply([], now)).toBeUndefined()
  expect(cachedReply([reply(), { type: 'system', subtype: 'compact_boundary' }], now)).toBeUndefined()
  const old = reply('claude-sonnet-4-6', 301_000)
  expect(cachedReply([old], now, 300_000)).toBeUndefined()
  expect(cachedReply([old], now, 3_600_000)).toBe(old)
  expect(cachedReply([reply('claude-sonnet-4-6', 3_600_000)], now, 3_600_000)).toBeUndefined()
})

test('effort changes use the actual model of the reply, including plan sessions', () => {
  const cached = cachedReply([reply('claude-opus-4-6')], now)
  expect(needsEffortWarning(cached, 'high', 'high')).toBe(false)
  expect(needsEffortWarning(cached, 'high', 'low')).toBe(true)
  expect(needsEffortWarning(cachedReply([reply('claude-opus-5-5')], now), 'high', 'low')).toBe(false)
  expect(needsEffortWarning(undefined, 'high', 'low')).toBe(false)
})
