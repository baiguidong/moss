import { expect, test } from 'bun:test'
import { createUserMessage } from '../../../utils/messages.js'
import { omitRejectedMedia, rejectedMediaKey } from '../rejectedMedia.js'

const image = () => ({
  type: 'image' as const,
  source: { type: 'base64' as const, media_type: 'image/png' as const, data: 'YWFh' },
})

test('uses the sent source to identify just one of two messages containing identical image bytes', () => {
  const a = image()
  const b = image()
  const first = createUserMessage({ content: [a] })
  const last = createUserMessage({ content: [b] })
  const history = [first, last]
  const key = rejectedMediaKey('messages.0.content.1.image: rejected', [
    { role: 'user', content: [a, { ...b }] },
  ], history)
  expect(key).toBe(`${last.uuid}:0:0:image`)
  const stripped = omitRejectedMedia(history, new Set([key!]))
  expect(stripped[0]).toBe(first)
  expect(JSON.stringify(stripped[1])).not.toContain('YWFh')
  expect(JSON.stringify(last)).toContain('YWFh')
})

test('ignores malformed positions, mismatched types, ambiguous results and absent originals', () => {
  const a = image()
  const b = image()
  const history = [createUserMessage({ content: [a, b] })]
  const wire = [{ role: 'user' as const, content: [a, b] }]
  for (const field of [
    'image', 'messages.2.content.0.image', 'messages.0.content.2.image',
    'messages.0.content.0.document', 'messages.0.content.0.content.0.image',
    'messages.0.content.0.image.source.data',
  ]) {
    expect(rejectedMediaKey(field + ': rejected', wire, history)).toBeUndefined()
  }
  const field = 'messages.0.content.0.image: rejected'
  expect(rejectedMediaKey(field, wire, [])).toBeUndefined()
  expect(rejectedMediaKey(field, wire, [createUserMessage({ content: [a, a] })])).toBeUndefined()
  expect(rejectedMediaKey(field, [{ role: 'user', content: [
    { type: 'tool_result', tool_use_id: 'read', content: [a, b] },
  ] }], history)).toBeUndefined()
})
