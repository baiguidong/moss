import { expect, test } from 'bun:test'
import { McpServerConfigForProcessTransportSchema } from '../../entrypoints/sdk/coreSchemas.js'
import { applyAppToolPolicy } from '../../utils/appToolPolicy.js'
import { fetchToolsForClient } from './client.js'
import { McpServerConfigSchema } from './types.js'

test('legacy elicitation compatibility can be selected per server in file and SDK settings', () => {
  for (const config of [
    { command: 'node' }, { type: 'http', url: 'https://example.test' },
    { type: 'sse', url: 'https://example.test' },
  ]) {
    for (const schema of [McpServerConfigSchema(), McpServerConfigForProcessTransportSchema()]) {
      expect(schema.parse(config)).not.toHaveProperty('bareElicitationCapability')
      for (const value of [true, false]) {
        expect(schema.parse({ ...config, bareElicitationCapability: value })).toHaveProperty('bareElicitationCapability', value)
      }
      expect(schema.safeParse({ ...config, bareElicitationCapability: 'true' }).success).toBe(false)
    }
  }
})

test('server tool loading is optional and boolean in file and SDK configs', () => {
  for (const config of [
    { command: 'node' }, { type: 'http', url: 'https://example.test' },
    { type: 'sse', url: 'https://example.test' }, { type: 'sdk', name: 'sample' },
  ]) {
    for (const schema of [McpServerConfigSchema(), McpServerConfigForProcessTransportSchema()]) {
      expect(schema.parse(config)).not.toHaveProperty('alwaysLoad')
      for (const flag of [false, true]) {
        expect(schema.parse({ ...config, alwaysLoad: flag }).alwaysLoad).toBe(flag)
      }
      expect(schema.safeParse({ ...config, alwaysLoad: 'false' }).success).toBe(false)
    }
  }
})

test('configured and dynamic servers apply tool metadata to the initial tool set', async () => {
  const cases = [
    { server: undefined, dynamic: [false, true, false], user: [false, true, false] },
    { server: true, dynamic: [true, true, false], user: [true, true, true] },
    { server: false, dynamic: [false, false, false], user: [false, false, false] },
  ]
  for (const scope of ['dynamic', 'user'] as const) {
    for (const { server, ...expected } of cases) {
      const name = `loading-${scope}-${server}`
      const listed = [undefined, true, false].map((flag, i) => ({
        name: 'lookup' + i, inputSchema: { type: 'object' as const },
        ...(flag !== undefined && { _meta: { 'anthropic/alwaysLoad': flag } }),
      }))
      const tools = await fetchToolsForClient({
        type: 'connected', name, capabilities: { tools: {} },
        config: { type: 'sdk', name, scope, ...(server !== undefined && { alwaysLoad: server }) },
        deferredTools: { tools: listed },
      } as never)
      expect(tools.map(tool => tool.alwaysLoad)).toEqual(expected[scope])
      if (scope === 'dynamic' && server === false) {
        const appOwner = { mcpServers: { [name]: { appId: 'example.tool', toolScope: 'session' as const } } }
        expect(applyAppToolPolicy(tools, { ...appOwner, appIds: [] })).toHaveLength(0)
        const selected = applyAppToolPolicy(tools, { ...appOwner, appIds: ['example.tool'] })
        expect(selected.map(tool => tool.alwaysLoad)).toEqual([true, true, true])
        expect(tools.map(tool => tool.alwaysLoad)).toEqual([false, false, false])
      }
    }
  }
})
