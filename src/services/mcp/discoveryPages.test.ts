import { expect, test } from 'bun:test'
import { discoveryPages } from './discoveryPages'

test('resource and prompt discovery follows cursors even through empty pages', async () => {
  const pages = await discoveryPages(async cursor => ({
    nextCursor: cursor === undefined ? 'a' : 'b',
    items: cursor ? [cursor] : [],
  }))
  expect(pages.flatMap(page => page.items)).toEqual(['a', 'b'])
})

test('discovery does not publish a partial list on failure or walk endlessly', async () => {
  await expect(discoveryPages(async cursor => {
    if (cursor) throw new Error('offline')
    return { nextCursor: 'next' }
  })).rejects.toThrow('offline')
  let calls = 0
  await discoveryPages(async () => ({ nextCursor: String(++calls) }))
  expect(calls).toBe(100)
})
