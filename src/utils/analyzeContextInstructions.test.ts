import { expect, test } from 'bun:test'
import { estimateMcpInstructions } from './analyzeContext.js'
import type { MCPServerConnection } from '../services/mcp/types.js'
import type { Message } from '../types/message.js'

const description = 'Keep answers short and use the fixture tools when asked. '
const client = (name: string, instructions?: string) =>
  ({ type: 'connected', name, instructions }) as MCPServerConnection

test('only connected servers with instructions contribute to context', () => {
  expect(estimateMcpInstructions([
    client('empty'), { type: 'failed', name: 'offline' } as MCPServerConnection,
  ], [])).toEqual({ total: 0, inMessages: 0 })
  expect(estimateMcpInstructions([client('sample261', description.repeat(20))], []))
    .toEqual({ total: 384, inMessages: 0 })
})

test('account only once for instructions already included in messages', () => {
  const message = {
    type: 'attachment', attachment: { type: 'mcp_instructions_delta', addedNames: ['sample261'] },
  } as Message
  expect(estimateMcpInstructions([
    client('sample261', description), client('sample262', description),
  ], [message, message])).toEqual({ total: 46, inMessages: 23 })
})
