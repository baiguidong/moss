import { expect, test } from 'bun:test'
import { invalidateNotifications } from './notifications.js'

test('invalidates the currently displayed notification immediately', () => {
  const result = invalidateNotifications(
    { key: 'old', priority: 'high', text: 'old' },
    [{ key: 'queued', priority: 'low', text: 'queued' }],
    ['old', 'queued'],
  )
  expect(result.current).toBeNull()
  expect(result.queue).toEqual([])
})

test('leaves notifications untouched without invalidation keys', () => {
  const current = { key: 'old', priority: 'high', text: 'old' } as const
  const queue = [{ key: 'queued', priority: 'low', text: 'queued' } as const]
  expect(invalidateNotifications(current, queue, undefined)).toEqual({ current, queue })
})
