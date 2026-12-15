import { expect, test } from 'bun:test'
import { parseNonStreamingReply } from './nonStreamingReply.js'

const message = {
  model: 'local-model',
  content: [{ type: 'text', text: 'hello' }],
  usage: { input_tokens: 12, output_tokens: 4 },
}

test('recover a complete Messages reply served as plain text exactly once', () => {
  expect(parseNonStreamingReply(' \n' + JSON.stringify(message) + '\t')).toEqual(message)
  expect(parseNonStreamingReply(message)).toBe(message)
  const double = JSON.stringify(JSON.stringify(message))
  expect(parseNonStreamingReply(double)).toBe(double)
})

test('keep non-message responses on the existing error path', () => {
  for (const value of [
    undefined, null, '', '  ', '<html>error</html>', '{broken', '[]',
    JSON.stringify({ ...message, usage: undefined }),
    JSON.stringify({ ...message, model: 3 }),
    JSON.stringify({ ...message, content: {} }),
  ]) expect(parseNonStreamingReply(value)).toBe(value)
})
