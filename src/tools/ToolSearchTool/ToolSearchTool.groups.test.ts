import { describe, expect, test } from 'bun:test'
import { getEmptyToolPermissionContext, type Tool, type ToolUseContext } from '../../Tool.js'
import { fetchToolsForClient } from '../../services/mcp/client.js'
import { buildMcpToolName } from '../../services/mcp/mcpStringUtils.js'
import { filterToolsByDenyRules } from '../../tools.js'
import { extractDiscoveredToolNames, mentionedNativeTools } from '../../utils/toolSearch.js'
import { createAppContributionTools } from '../AppContributionTool/AppContributionTool.js'
import { MossTools } from '../MossTool/MossTool.js'
import { expandMatchesWithConfiguredGroups, ToolSearchTool } from './ToolSearchTool.js'

function mcpTool(serverName: string, toolName: string, name = buildMcpToolName(serverName, toolName)): Tool {
  return {
    name, isMcp: true, mcpInfo: { serverName, toolName },
    prompt: async () => toolName.replaceAll('_', ' '),
    call: async () => { throw new Error('Discovery must not execute tools') },
  } as Tool
}
const browser = ['browser_navigate', 'browser_click', 'browser_snapshot', 'browser_type', 'browser_tabs', 'browser_wait_for', 'browser_take_screenshot']
  .map(name => mcpTool('playwright-cdp', name))
const names = (tools: Tool[]) => tools.map(tool => tool.name)
const search = (tools: Tool[], query: string, max_results = 1) => ToolSearchTool.call({ query, max_results }, {
  options: { tools }, getAppState: () => ({ mcp: { clients: [] } }),
} as unknown as ToolUseContext)

test('ToolSearch distinguishes failed discovery from an empty catalog on both search paths', async () => {
  const clients = [
    { name: 'empty', type: 'connected' },
    { name: 'offline', type: 'failed' },
    { name: 'late', type: 'pending' },
    { name: 'catalog', type: 'connected', toolListFailed: true },
  ]
  const context = { options: { tools: browser }, getAppState: () => ({ mcp: { clients } }) } as unknown as ToolUseContext
  for (const query of ['select:nonexistent', 'nonexistent']) {
    const { data } = await ToolSearchTool.call({ query, max_results: 1 }, context)
    expect(data.failed_mcp_tool_lists).toEqual(['catalog'])
    expect(data.pending_mcp_servers).toEqual(['late'])
    const block = ToolSearchTool.mapToolResultToToolResultBlockParam(data, 'probe')
    expect(block.content).toContain('failed to load')
    expect(block.content).not.toContain('offline')
  }
  expect((await ToolSearchTool.call({ query: 'select:browser_click', max_results: 1 }, context)).data.failed_mcp_tool_lists).toBeUndefined()
})
test('search uses only the refreshed permitted pool after a catalog change', async () => {
  const stale = mcpTool('fixture', 'removed')
  const added = mcpTool('fixture', 'added')
  const result = await ToolSearchTool.call({ query: 'select:removed,added', max_results: 2 }, {
    options: { tools: [stale], refreshTools: () => [added] },
    getAppState: () => ({ mcp: { clients: [] } }),
  } as unknown as ToolUseContext)
  expect(result.data.matches).toEqual([added.name])
})

const appTools = createAppContributionTools([
  { appId: 'example.catalog', id: 'example.catalog/search', name: 'search', title: 'Search Catalog', description: 'Find records in catalog' },
  { appId: 'example.catalog', id: 'example.catalog/lookup', name: 'lookup', title: 'Lookup Catalog', description: 'Retrieve a record' },
  // A different App may have the same normalized prefix, so grouping must use its actual ID.
  { appId: 'example-catalog', id: 'example-catalog/import', name: 'import', title: 'Import', description: 'Upload a file' },
].map(tool => ({ ...tool, effect: 'read' as const, inputSchemaDocument: { type: 'object' } })))

const desktop = createAppContributionTools([{
  appId: 'example.control', id: 'example.control/computer_use', name: 'computer_use',
  title: '电脑操控', appDisplayName: '电脑操控', hostPermissionManaged: true,
  effect: 'write', description: 'Control native applications', inputSchemaDocument: { type: 'object' },
}])

describe('deferred native tool discovery', () => {
  test.each(['computer_use browser', 'browser COMPUTER_USE', '+computer_use browser', '电脑操控'])(
    'specific App query %s does not activate the browser group', async query => {
      expect((await search([...browser, ...desktop], query, 5)).data.matches).toEqual(['computer_use'])
    },
  )
  test('explicit names respect required terms and the available pool', async () => {
    expect((await search([...desktop, ...browser], '+browser computer_use')).data.matches).toEqual(names(browser))
    expect((await search(browser, 'computer_use browser')).data.matches).toEqual(names(browser))
    expect((await search([...desktop, ...browser], 'computer_use browser_click', 2)).data.matches)
      .toEqual(['computer_use', ...names(browser)])
  })
  test('only an explicit native App mention gets a lookup hint before discovery', () => {
    const prompt = '使用电脑操控，打开计算器'
    const deferred = new Set(['computer_use'])
    expect(mentionedNativeTools(prompt, desktop, deferred, new Set())).toEqual(['computer_use'])
    expect(mentionedNativeTools('打开计算器', desktop, deferred, new Set())).toEqual([])
    expect(mentionedNativeTools(prompt, desktop, deferred, deferred)).toEqual([])
    expect(mentionedNativeTools(prompt, desktop, new Set(), new Set())).toEqual([])
    expect(mentionedNativeTools(prompt, [], deferred, new Set())).toEqual([])
    expect(mentionedNativeTools(prompt, [{ ...desktop[0]!, requiresInteractiveMainSession: false }], deferred, new Set())).toEqual([])
  })
})

describe('provider tool group activation', () => {
  test('select resolves exact MCP short names inside the permitted session pool', async () => {
    const pool = [mcpTool('one', 'probe'), mcpTool('two', 'probe')]
    expect((await search(pool, 'select:probe,missing,probe')).data.matches).toEqual(names(pool))
    expect((await search(pool.slice(1), 'select:probe')).data.matches).toEqual(names(pool.slice(1)))
    expect((await search(pool, 'select:PROBE')).data.matches).toEqual([])
    const exact = { name: 'probe' } as Tool
    expect((await search([...pool, exact], 'select:probe')).data.matches).toEqual(['probe'])
  })
  test('native child services expand independently within the same App', async () => {
    const children = createAppContributionTools(['sales', 'sales', 'support'].map((serviceId, index) => ({
      appId: 'customer.services', id: `customer.services/tool-${index}`, name: `tool_${index}`,
      title: `Tool ${index}`, description: `Read ${serviceId}`, effect: 'read' as const,
      toolSelection: 'services' as const, serviceId, inputSchemaDocument: { type: 'object' },
    })))
    const result = await search(children, `select:${children[0]!.name}`)
    expect(result.data.matches).toEqual(names(children.slice(0, 2)))
    expect(result.data.matches).not.toContain(children[2]!.name)
  })
  test('Browser Use App tools remain separate from a customer service with the same local name', async () => {
    const appBrowser = ['browser_navigate', 'browser_click', 'browser_snapshot']
      .map(name => mcpTool('moss_browser_use__playwright-cdp', name))
    const result = await search([...MossTools, ...appBrowser, ...browser], `select:${appBrowser[0]!.name}`)
    expect(result.data.matches).toEqual(names(appBrowser))
  })
  test.each([
    'browser_navigate',
    'browser navigate',
    `select:${browser[0]!.name}`,
    'mcp__playwright-cdp',
  ])('MCP query %s activates the full server group even when max_results is one', async query => {
    const other = mcpTool('another-browser', 'browser_close')
    const result = await search([...MossTools, ...browser, other, ...appTools], query)
    expect(result.data.matches).toEqual(names(browser))
    expect(result.data.matches).not.toContain(other.name)
  })

  test.each(['select:search', 'find records'])('App query %s activates only tools from the same actual App ID', async query => {
    expect(appTools[0]!.appInfo).toMatchObject({ appId: 'example.catalog', toolScope: 'session' })
    const result = await search([...appTools, ...browser], query)
    expect(result.data.matches).toEqual(names(appTools.slice(0, 2)))
  })

  test('server metadata keeps separator-containing names and unprefixed SDK tools isolated', () => {
    const grouped = [mcpTool('example__browser', 'navigate'), mcpTool('example__browser', 'click')]
    const other = mcpTool('example__browser__other', 'navigate')
    expect(expandMatchesWithConfiguredGroups([grouped[0]!.name], [...grouped, other])).toEqual(names(grouped))
    const sdk = [mcpTool('sdk-connector', 'connector_cli_setup', 'connector_cli_setup'), mcpTool('sdk-connector', 'query', 'query')]
    const pool = [...MossTools.filter(tool => tool.name !== 'connector_cli_setup'), ...sdk]
    expect(expandMatchesWithConfiguredGroups(['connector_cli_setup'], pool)).toEqual(names(sdk))
    expect(expandMatchesWithConfiguredGroups(['connector_mcp_authenticate'], pool)).not.toContain('connector_cli_setup')
  })

  test('multiple matches deduplicate groups and remain scoped to the current pool', () => {
    const matches = [browser[0]!.name, appTools[0]!.name, browser[1]!.name, appTools[1]!.name]
    expect(expandMatchesWithConfiguredGroups(matches, [...browser, ...appTools])).toEqual([
      ...names(browser), ...names(appTools.slice(0, 2)),
    ])
    expect(expandMatchesWithConfiguredGroups([browser[0]!.name], browser.slice(0, 1))).toEqual([browser[0]!.name])
    expect(expandMatchesWithConfiguredGroups([browser[0]!.name], browser.slice(1))).toEqual([])
  })

  test('tools lacking provider metadata remain individual even if they have MCP-like names', () => {
    const unknown = [{ name: 'mcp__legacy__read', isMcp: true }, { name: 'mcp__legacy__write', isMcp: true }] as Tool[]
    expect(expandMatchesWithConfiguredGroups([unknown[0]!.name], unknown)).toEqual([unknown[0]!.name])
  })

  test('real MCP conversion removes excluded tools before group expansion and permission filtering remains effective', async () => {
    const converted = await fetchToolsForClient({
      type: 'connected', name: 'group-exclusion-fixture', capabilities: { tools: {} },
      config: { type: 'stdio', command: 'fixture', disabledTools: ['browser_snapshot'] },
      client: { request: async () => ({ tools: browser.slice(0, 3).map(tool => ({ name: tool.mcpInfo!.toolName, inputSchema: { type: 'object' } })) }) },
    } as never)
    expect(converted).toHaveLength(2)
    const permission = { ...getEmptyToolPermissionContext(), alwaysDenyRules: { session: [converted[1]!.name, appTools[1]!.name] } }
    const permitted = filterToolsByDenyRules([...converted, ...appTools], permission)
    const result = await search(permitted, `select:${converted[0]!.name},${appTools[0]!.name}`)
    expect(result.data.matches).toEqual([converted[0]!.name, appTools[0]!.name])
    expect((await search(permitted, `select:${converted[1]!.name},${appTools[1]!.name}`)).data.matches).toEqual([])
  })

  test('entire MCP and App groups persist through history restoration and compaction, without carrying into a new conversation', async () => {
    const result = await search([...browser, ...appTools], `select:${browser[0]!.name},${appTools[0]!.name}`)
    const block = ToolSearchTool.mapToolResultToToolResultBlockParam(result.data, 'activate-groups')
    const discovered = extractDiscoveredToolNames([
      { type: 'assistant', message: { content: [{ type: 'tool_use', id: 'activate-groups', name: 'ToolSearch', input: {} }] } },
      { type: 'user', message: { content: [block] } },
    ] as never)
    expect([...discovered]).toEqual([...names(browser), ...names(appTools.slice(0, 2))])
    expect(extractDiscoveredToolNames([
      { type: 'system', subtype: 'compact_boundary', compactMetadata: { preCompactDiscoveredTools: [...discovered] } },
    ] as never)).toEqual(discovered)
    expect(extractDiscoveredToolNames([]).size).toBe(0)
  })
})
