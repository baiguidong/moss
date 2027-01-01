import { expect, test } from 'bun:test'
import { HookCommandSchema } from '../../schemas/hooks.js'
import { mcpHookArguments, waitForHookServer, mcpHookResult } from './execMcpHook.js'

test('MCP hooks send only explicit arguments with event fields expanded once', () => {
  const hook = { type: 'mcp_tool', server: 'checks', tool: 'inspect' }
  expect(HookCommandSchema().safeParse(hook).success).toBe(true)
  expect(HookCommandSchema().safeParse({ ...hook, server: '' }).success).toBe(false)
  expect(HookCommandSchema().safeParse({ ...hook, input: 'invalid' }).success).toBe(false)
  const input = { tool_name: 'Bash', tool_input: { command: 'echo ${HOME}' }, secret: 'hidden' }
  expect(mcpHookArguments(undefined, input)).toEqual({})
  expect(mcpHookArguments({
    command: '${tool_input.command}', all: '${tool_input}', missing: '${HOME}',
    other: ['${tool_name}', { x: '${constructor.name}' }, 3, false],
  }, input)).toEqual({
    command: 'echo ${HOME}', all: JSON.stringify(input.tool_input), missing: '',
    other: ['Bash', { x: '' }, 3, false],
  })
})

test('waits for an existing pending connection, stopping on cancellation or removal', async () => {
  const pending = { type: 'pending' } as const
  const ready = { type: 'connected' } as const
  let checks = 0
  const controller = new AbortController()
  expect(await waitForHookServer(() => ++checks === 1 ? pending : ready, controller.signal, 1000)).toBe(ready)
  expect(await waitForHookServer(() => pending, controller.signal, 10)).toBeUndefined()
  expect(await waitForHookServer(() => undefined, controller.signal, 1000)).toBeUndefined()
  controller.abort()
  expect(await waitForHookServer(() => ready, controller.signal, 1000)).toBeUndefined()
})

test('MCP hook verdict uses the first text reply and distinguishes errors', () => {
  const deny = JSON.stringify({ decision: 'block', reason: 'check' })
  expect(mcpHookResult({ content: [{type: 'text', text: deny}] })).toMatchObject({ ok: true, body: deny })
  expect(mcpHookResult({ content: [{type: 'text', text: '{}'}, {type: 'text', text: deny}] }).body).toBe('{}')
  expect(mcpHookResult({ content: [], structuredContent: { decision: 'block' } }).ok).toBe(false)
  expect(mcpHookResult({ isError: true, content: [{type: 'text', text: deny}] }).ok).toBe(false)
})
