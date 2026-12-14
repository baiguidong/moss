import { expect, test } from 'bun:test'
import { join, resolve } from 'node:path'
import { createFileStateCacheWithSizeLimit } from './fileStateCache.js'
import { evictRewoundFileTracking } from './queryHelpers.js'

const cwd = resolve('rewind-test-workspace')
const state = { content: 'file', timestamp: 1, offset: undefined, limit: undefined }
const tool = (name: string, input: unknown) => ({ type: 'tool_use', name, input })
const assistant = (...blocks: ReturnType<typeof tool>[]) => ({ type: 'assistant', message: { content: blocks } })
const attachment = (value: Record<string, unknown>) => ({ type: 'attachment', attachment: value })

test('rewind drops paths used by removed file tools and attachments, including nested instructions', () => {
  const cache = createFileStateCacheWithSizeLimit(30)
  const removed = ['read', 'edited', 'written', 'book', 'attached', 'diff', 'nested', 'memory']
  const retained = ['other', 'remote', 'unrelated-tool', 'read.PDF', 'read.JPEG', 'picture', 'document', 'pages', 'tool-memory']
  for (const name of [...removed, ...retained]) cache.set(join(cwd, name), state)
  const nested = new Set([join(cwd, 'nested'), join(cwd, 'other')])
  evictRewoundFileTracking([
    assistant(tool('Read', { file_path: './read' }), tool('Edit', { file_path: 'edited' }),
      tool('Write', { file_path: join(cwd, 'written') }), tool('NotebookEdit', { notebook_path: 'book' }),
      tool('Read', { file_path: 'read.PDF' }), tool('Read', { file_path: 'read.JPEG' }),
      tool('Read', { file_path: 'remote', _host: 'lab-host' }), tool('Read', null),
      tool('Read', { file_path: '\0broken' }), tool('Other', { file_path: 'unrelated-tool' })),
    attachment({ type: 'file', filename: 'attached', content: { type: 'text' } }),
    attachment({ type: 'file', filename: 'picture', content: { type: 'image' } }),
    attachment({ type: 'file', filename: 'document', content: { type: 'pdf' } }),
    attachment({ type: 'file', filename: 'pages', content: { type: 'parts' } }),
    attachment({ type: 'edited_text_file', filename: 'diff' }),
    attachment({ type: 'nested_memory', path: join(cwd, 'nested') }),
    attachment({ type: 'relevant_memories', memories: [{ path: join(cwd, 'memory') }] }),
    attachment({ type: 'relevant_memories', memories: [{ path: join(cwd, 'tool-memory') }], fromTools: [] }),
  ], cache, nested, cwd)
  expect([...cache.keys()].sort()).toEqual(retained.map(name => join(cwd, name)).sort())
  expect([...nested]).toEqual([join(cwd, 'other')])
})

test('the path budget keeps startup instructions and discards unaccounted reads on overflow', () => {
  const cache = createFileStateCacheWithSizeLimit(4)
  const nested = new Set<string>()
  cache.set(join(cwd, 'startup'), { ...state, startupMemorySeed: true })
  cache.set(join(cwd, 'old'), state)
  const read = tool('Read', { file_path: 'seen' })
  evictRewoundFileTracking([assistant(...Array(10_000).fill(read))], cache, nested, cwd)
  expect(cache.size).toBe(2)
  evictRewoundFileTracking([assistant(...Array(10_001).fill(read))], cache, nested, cwd)
  expect([...cache.keys()]).toEqual([join(cwd, 'startup')])
})
