import { expect, test } from 'bun:test'
import { createUserMessage, normalizeMessagesForAPI } from '../../utils/messages.js'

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
