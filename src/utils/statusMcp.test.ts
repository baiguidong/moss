import { expect, test } from 'bun:test'
import { stripVTControlCharacters } from 'node:util'
import type { MCPServerConnection } from '../services/mcp/types.js'
import { buildMcpProperties } from './status.js'

function summary(...types: MCPServerConnection['type'][]) {
  const clients = types.map((type, i) => ({ type, name: String(i) }))
  clients.push({ type: 'failed', name: 'ide' })
  const result = buildMcpProperties(clients as MCPServerConnection[], 'dark')
  return stripVTControlCharacters(String(result[0]?.value ?? ''))
}

test('disabled MCP servers are not failures on the status page', () => {
  expect(summary()).toBe('')
  expect(summary('disabled')).toBe('1 disabled · /mcp')
  expect(summary('failed')).toBe('1 failed · /mcp')
})

test('count each visible MCP state separately and exclude the IDE', () => {
  const label = summary('connected', 'needs-auth', 'pending', 'disabled', 'failed', 'disabled')
  for (const state of ['1 connected', '1 need auth', '1 pending', '2 disabled', '1 failed']) {
    expect(label).toContain(state)
  }
})
