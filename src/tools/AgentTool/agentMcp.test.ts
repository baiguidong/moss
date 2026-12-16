import { expect, test } from 'bun:test'
import { inlineMcpEntry, mainAgentMcpConfigs } from './agentMcp.js'

const config = { command: 'fixture', args: [] }
const mcpServers = ['disk', { fixture: config }]
const trusted = () => true
const untrusted = () => false

test('strict mode only keeps explicit main agent inline servers', () => {
  const explicit = mainAgentMcpConfigs({ source: 'flagSettings', mcpServers }, true, untrusted)
  expect(explicit).toEqual({ fixture: { ...config, scope: 'dynamic' } })
  expect(mainAgentMcpConfigs({ source: 'userSettings', mcpServers }, true, trusted)).toEqual({})
})

test('project inline servers require trust even for headless sessions', () => {
  const agent = { source: 'projectSettings' as const, mcpServers }
  expect(mainAgentMcpConfigs(agent, false, untrusted)).toEqual({})
  expect(mainAgentMcpConfigs(agent, false, trusted)).toHaveProperty('fixture')
  expect(mainAgentMcpConfigs(agent, true, trusted)).toEqual({})
})

test('agent inline servers have a single name and cannot claim host transports', () => {
  expect(inlineMcpEntry({ a: config, b: config })).toBeUndefined()
  expect(inlineMcpEntry({ 'claude-in-chrome': config })).toBeUndefined()
  expect(inlineMcpEntry({ local: { type: 'sdk', name: 'local' } })).toBeUndefined()
})
