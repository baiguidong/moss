import { expect, test } from 'bun:test'
import { createUserMessage, normalizeMessagesForAPI } from '../../utils/messages.js'
import { extractReadFilesFromMessages } from '../../utils/queryHelpers.js'

test('restore only complete compact snapshots paired with the current summary', () => {
  const { boundary, summary } = fixture()
  const filename = '/outside/file.txt'
  const file = { filePath: filename, startLine: 1, numLines: 2, totalLines: 2, content: 'one\ntwo' }
  const restore = (overrides = {}, tail: unknown[] = [summary], prefix: unknown[] = []) => {
    const entries = [boundary.compactMetadata.context.entries[0], {
      id: 'file', kind: 'attachment', content: {
        type: 'file', filename, content: { type: 'text', file: { ...file, ...overrides } },
      },
    }]
    const current = { ...boundary, timestamp: new Date(1234).toISOString(), compactMetadata: { context: { version: 1, entries } } }
    return extractReadFilesFromMessages([...prefix, current, ...tail] as Parameters<typeof extractReadFilesFromMessages>[0],
      '/workspace', 10, { confirmedReadsOnly: true }).get(filename)
  }
  expect(restore()).toMatchObject({ content: file.content, timestamp: 1234, contentNotInModelContext: true })
  for (const overrides of [{ startLine: 2 }, { numLines: 1 }, { truncatedByTokenCap: true }, { filePath: '/other' }]) {
    expect(restore(overrides)).toBeUndefined()
  }
  expect(restore({}, [fixture().summary])).toBeUndefined()
  expect(restore({}, [], [summary])).toBeUndefined()
  expect(restore({}, [summary, fixture().boundary])).toBeUndefined()
})

function fixture() {
  const summary = createUserMessage({ content: 'summary', isCompactSummary: true })
  const entries = [
    { id: summary.uuid, kind: 'summary', content: 'summary' },
    ...['beta', 'alpha', 'zeta', 'alpha'].map(name => ({
      id: name, kind: 'attachment', role: 'attachment',
      content: { type: 'file', filename: '/' + name + '.txt', content: 'private body' },
    })),
  ]
  const boundary = {
    type: 'system', subtype: 'compact_boundary',
    compactMetadata: { context: { version: 1, entries } },
  }
  return { boundary, summary }
}

function request(...messages: unknown[]) {
  return JSON.stringify(normalizeMessagesForAPI(messages as Parameters<typeof normalizeMessagesForAPI>[0]))
}

test('restored compact file notes retain order without file contents or duplicates', () => {
  const { boundary, summary } = fixture()
  const result = request(boundary, summary)
  expect(result.match(/\w+\.txt/g)).toEqual(['beta.txt', 'alpha.txt', 'zeta.txt'])
  expect(result).not.toContain('private body')
  expect(summary.message.content).toBe('summary')
})

test('unrelated boundaries do not reintroduce file names', () => {
  const { boundary, summary } = fixture()
  expect(request(boundary, createUserMessage({ content: 'different' }))).not.toContain('beta.txt')
  expect(request(boundary, summary, fixture().boundary)).not.toContain('beta.txt')
})
