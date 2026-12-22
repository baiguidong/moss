import { expect, test } from 'bun:test'
import { updateDynamicMcpServer } from './dynamicMcpTools.js'
import type { DynamicMcpState } from './print.js'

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
