import { expect, test } from 'bun:test'
import type { ToolUseContext } from '../Tool.js'
import { createAttachmentMessage, memoryFilesToAttachments, nestedMemoryCharLimit } from './attachments.js'
import { createFileStateCacheWithSizeLimit } from './fileStateCache.js'
import { normalizeAttachmentForAPI } from './messages.js'

test('nested instruction limits follow the active context window', () => {
  expect(nestedMemoryCharLimit('fixture', 200_000)).toBe(40_000)
  expect(nestedMemoryCharLimit('fixture', 1_000_000)).toBe(150_000)
  expect(nestedMemoryCharLimit('claude-sonnet-4-6[1m]', 1_000_000)).toBe(200_000)
})

test('only the latest visible nested rule suppresses reattachment after resume', () => {
  const path = 'nested/CLAUDE.md'
  const file = { path, type: 'Project' as const, content: 'current' }
  const saved = (content: string) => createAttachmentMessage({
    type: 'nested_memory', path, displayPath: path, content: { ...file, content },
  })
  const restore = (messages: unknown[]) => memoryFilesToAttachments([file], {
    readFileState: createFileStateCacheWithSizeLimit(10),
    loadedNestedMemoryPaths: new Set<string>(), messages,
  } as unknown as ToolUseContext)
  expect(restore([saved('earlier'), saved('current')])).toHaveLength(0)
  expect(restore([saved('current'), saved('edited')])).toHaveLength(1)
  expect(restore([saved('current'), { type: 'system', subtype: 'compact_boundary' }])).toHaveLength(1)
})

test('nested instructions keep full disk state but only send the start and a continuation offset', () => {
  const state = createFileStateCacheWithSizeLimit(10)
  const ctx = { readFileState: state, options: { mainLoopModel: 'fixture' } } as unknown as ToolUseContext
  const path = 'MOSS.md'
  const content = 'Line one\n' + 'test line\n'.repeat(12000) + 'TAIL-CHECK'
  const [attachment] = memoryFilesToAttachments([{ path, type: 'Project', content }], ctx)
  if (attachment?.type !== 'nested_memory') throw new Error('Missing instruction')
  expect(attachment.content.content).toHaveLength(40104)
  expect(attachment.content.content).toContain('offset=4001')
  expect(JSON.stringify(normalizeAttachmentForAPI(attachment))).not.toContain('TAIL-CHECK')
  expect(state.get(path)).toMatchObject({ content, isPartialView: true })
  expect(state.holdsOnlyStartOf(path)).toBe(true)
  state.set(path, { content: 'next', timestamp: 1, offset: 4001, limit: 1 })
  expect(state.holdsOnlyStartOf(path)).toBe(true)
  state.set(path, { content, timestamp: 1, offset: 1, limit: undefined })
  expect(state.holdsOnlyStartOf(path)).toBe(false)
})

test('managed instructions and exact limits retain all text, long single lines restart at 1', () => {
  for (const [type, length, partial] of [
    ['Managed', 40001, false], ['Project', 40000, false], ['Local', 40001, true],
  ] as const) {
    const state = createFileStateCacheWithSizeLimit(10)
    const ctx = { readFileState: state, options: { mainLoopModel: 'fixture' } } as unknown as ToolUseContext
    const path = 'MOSS.md'
    const content = 'x'.repeat(length)
    const [item] = memoryFilesToAttachments([{ path, type, content }], ctx)
    if (item?.type !== 'nested_memory') throw new Error('Missing instruction')
    expect(state.holdsOnlyStartOf(path)).toBe(partial)
    if (partial) expect(item.content.content).toContain('offset=1 and a limit')
    else expect(item.content.content).toBe(content)
  }
})
