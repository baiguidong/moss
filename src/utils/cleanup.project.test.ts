import { expect, test } from 'bun:test'
import { isProjectStorageEntry } from './cleanup'

test('session cleanup excludes project memory and reserved storage', () => {
  for (const name of ['memory', 'Memory', 'TINY_MEMORY', 'connector-downloads', '.session-aliases']) {
    expect(isProjectStorageEntry(name)).toBe(true)
  }
  expect(isProjectStorageEntry('0b096c00-35c9-4176-aebf-afcdeef73285')).toBe(false)
})
