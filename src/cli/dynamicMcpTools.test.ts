import { expect, test } from 'bun:test'
import { dynamicMcpComparisonConfig, updateDynamicMcpServer } from './dynamicMcpTools.js'
import type { DynamicMcpState } from './print.js'

test('dynamic HTTP comparison ignores key order without changing the transport URL', () => {
  const config = (query: string) => ({
    type: 'http' as const, scope: 'dynamic' as const, url: 'https://example.invalid/mcp?' + query,
    headers: { Authorization: 'fixture' },
  })
  const original = config('b=1&a=2&b=3#section')
  const comparable = dynamicMcpComparisonConfig(original)
  expect(comparable).toEqual(config('a=2&b=1&b=3#section'))
  expect(original.url).toEndWith('?b=1&a=2&b=3#section')
  for (const query of ['b=3&a=2&b=1#section', 'b=1&a=2&b=3#other', 'b=1&a=2&b=4#section']) {
    expect(dynamicMcpComparisonConfig(config(query))).not.toEqual(comparable)
  }
  expect(dynamicMcpComparisonConfig(config('a=hi%20hi&b=1'))).not.toEqual(
    dynamicMcpComparisonConfig(config('b=1&a=hi+hi')),
  )
  expect(dynamicMcpComparisonConfig(config('a&b=1'))).not.toEqual(
    dynamicMcpComparisonConfig(config('b=1&a=')),
  )
  expect(dynamicMcpComparisonConfig({ ...original, headers: {} })).not.toEqual(comparable)
})

test('disabling and re-enabling a dynamic server replaces only its tools', () => {
  const tool = (serverName: string, toolName: string) => ({
    name: `mcp__${serverName}__${toolName}`, isMcp: true, mcpInfo: { serverName, toolName },
  })
  const neighbor = tool('fixture_extra', 'keep')
  const state = {
    clients: [{ name: 'fixture', type: 'connected' }, { name: 'fixture_extra', type: 'connected' }],
    tools: [tool('fixture', 'old'), neighbor],
    configs: { fixture: {}, fixture_extra: {} },
  } as unknown as DynamicMcpState
  const off = updateDynamicMcpServer(state, { name: 'fixture', type: 'disabled' } as never, [])
  expect(off.tools.map(t => t.name)).toEqual([neighbor.name])
  expect(off.clients[0]?.type).toBe('disabled')
  expect(off.configs).toBe(state.configs)
  const fresh = tool('fixture', 'new')
  const on = updateDynamicMcpServer(off, state.clients[0]!, [fresh] as never)
  expect(on.tools.map(t => t.name)).toEqual([neighbor.name, fresh.name])
  expect(updateDynamicMcpServer(on, { name: 'static' } as never, [])).toBe(on)
})
