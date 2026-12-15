import { expect, test } from 'bun:test'
import { parseSessionIdentifier } from './sessionUrl.js'

test('hostless colon titles fall through to the local session search', () => {
  for (const name of ['task: test', 'foo:bar', 'file:sample', 'file:///test', 'x:y', 'a:b:c', 'foo:']) {
    expect(parseSessionIdentifier(name)).toBeNull()
  }
})

test('explicit session identifiers still take precedence over title lookup', () => {
  for (const name of ['foo://bar', 'http:title', 'https://example.invalid/test']) {
    expect(parseSessionIdentifier(name)?.isUrl).toBe(true)
  }
  for (const name of ['file.jsonl', 'C:\\project\\saved.JSONL']) {
    expect(parseSessionIdentifier(name)?.jsonlFile).toBe(name)
  }
  const id = '550e8400-e29b-41d4-a716-446655440000'
  expect(parseSessionIdentifier(id)?.sessionId).toBe(id)
})
