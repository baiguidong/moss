import { expect, test } from 'bun:test'
import {
  createTraceBodySnapshot,
  createTraceRequestSemantic,
  sanitizeTraceValue,
} from './traceRecord.js'

const json = JSON.stringify({
  password: 'private"private-tail',
  token: 'private-token',
  api_key: 'private-key',
  label: 'visible-label',
})
const command = `printf '%s' '${json}'`
const request = { messages: [{ role: 'user', content: command }] }

test.each([
  ['preview', () => createTraceBodySnapshot(request).preview],
  ['semantic request', () => createTraceRequestSemantic(request, 'anthropic')],
  ['metadata', () => sanitizeTraceValue({ command })],
] as const)('trace %s hides credentials inside shell JSON', (_, capture) => {
  const result = JSON.stringify(capture())
  expect(result).toContain('visible-label')
  expect(result).not.toContain('private')
  expect(request.messages[0]!.content).toContain('private-token')
})
