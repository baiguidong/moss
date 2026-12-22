import { describe, expect, test } from 'bun:test'
import type { Tool } from '../Tool.js'
import { applyAppToolPolicy } from './appToolPolicy.js'
import { isDeferredTool } from '../tools/ToolSearchTool/prompt.js'
import { expandMatchesWithConfiguredGroups } from '../tools/ToolSearchTool/ToolSearchTool.js'
import { filterToolsForSession } from './toolAvailability.js'
import { runWithSessionIdContext } from './sessionIdContext.js'
import { asSessionId } from '../types/ids.js'

const native = { name: 'native', appInfo: { appId: 'builder' }, deferLoading: true } as Tool
const global = { name: 'global', appInfo: { appId: 'global', toolScope: 'global' }, deferLoading: true } as Tool
const mcp = { name: 'mcp', isMcp: true, mcpInfo: { serverName: 'shared', toolName: 'lookup' }, alwaysLoad: true } as Tool
const tools = [native, global, mcp]
const owners = { shared: { appId: 'builder', toolScope: 'session' as const } }

describe('App tool scope', () => {
  test('prototype names only belong to an App when explicitly registered', () => {
    for (const serverName of ['constructor', 'toString', 'hasOwnProperty']) {
      const service = { ...mcp, mcpInfo: { serverName, toolName: 'lookup' } }
      const policy = { appIds: [], mcpServers: {} }
      expect(applyAppToolPolicy([service], policy)).toEqual([service])
      expect(applyAppToolPolicy([service], { ...policy, isolatedAppId: 'builder' })).toEqual([])
      const mcpServers = { [serverName]: owners.shared }
      expect(applyAppToolPolicy([service], { appIds: [], mcpServers })).toEqual([])
      expect(applyAppToolPolicy([service], { appIds: ['builder'], mcpServers })).toHaveLength(1)
    }
  })
  test('isolated assistants exclude resident, deferred and cached MCP tools before search expansion', () => {
    const core = { name: 'Read' } as Tool
    const own = { ...native, name: 'settings_read', appInfo: { appId: 'moss.buddy' } } as Tool
    const resident = { ...global, alwaysLoad: true } as Tool
    const pool = [core, own, native, resident, mcp]
    const policy = { appIds: ['moss.buddy', 'builder', 'global'], mcpServers: owners, isolatedAppId: 'moss.buddy' }
    const result = applyAppToolPolicy(pool, policy)
    expect(result.map(tool => tool.name)).toEqual(['Read', 'settings_read'])
    expect(expandMatchesWithConfiguredGroups(['global', 'mcp', 'native'], result)).toEqual([])
    expect(applyAppToolPolicy(pool, { appIds: ['builder'], mcpServers: owners }).map(tool => tool.name))
      .toContain('mcp')
  })
  test('defaults to session and excludes both native and MCP tools before group expansion', () => {
    const result = applyAppToolPolicy(tools, { appIds: [], mcpServers: owners })
    expect(result.map(t => t.name)).toEqual(['global'])
    expect(isDeferredTool(result[0]!)).toBe(true)
    expect(expandMatchesWithConfiguredGroups(['native', 'mcp'], result)).toEqual([])
  })
  test('selection pins every tool; removal and another session cannot reuse cached pinning', () => {
    const selected = applyAppToolPolicy(tools, { appIds: ['builder', 'global'], mcpServers: owners })
    expect(selected.every(t => !isDeferredTool(t))).toBe(true)
    expect(selected[2]).not.toBe(mcp)
    expect(native.alwaysLoad).toBeUndefined()
    expect(applyAppToolPolicy(tools, { appIds: [], mcpServers: owners }).map(t => t.name)).toEqual(['global'])
    const unselectedGlobalMcp = applyAppToolPolicy([mcp], { appIds: [], mcpServers: { shared: { appId: 'builder', toolScope: 'global' } } })
    expect(isDeferredTool(unselectedGlobalMcp[0]!)).toBe(true)
    expect(mcp.alwaysLoad).toBe(true)
  })
  test('dynamic and worker pools inherit the session policy through the shared filter', async () => {
    const a = runWithSessionIdContext(asSessionId('app-scope-a'), undefined, async () => {
      await Promise.resolve()
      return filterToolsForSession(tools)
    }, undefined, undefined, { executionEnvironment: 'desktop', appToolPolicy: { appIds: ['builder'], mcpServers: owners } })
    const b = runWithSessionIdContext(asSessionId('app-scope-b'), undefined, async () => {
      await Promise.resolve()
      return filterToolsForSession(tools)
    }, undefined, undefined, { executionEnvironment: 'desktop', appToolPolicy: { appIds: [], mcpServers: owners } })
    expect((await a).find(t => t.name === 'mcp')?.alwaysLoad).toBe(true)
    expect((await b).map(t => t.name)).toEqual(['global'])
  })
})

test('global resident tools are in the initial tool set without selecting an App', () => {
  const resident = { ...global, appInfo: { ...global.appInfo!, toolLoading: 'always' as const } }
  const result = applyAppToolPolicy([resident, global], { appIds: [], mcpServers: {} })
  expect(result.filter(tool => !isDeferredTool(tool)).map(tool => tool.appInfo?.toolLoading)).toEqual(['always'])
  expect(resident.alwaysLoad).toBeUndefined()
  const sessionOnly = { ...resident, appInfo: { ...resident.appInfo, toolScope: 'session' as const } }
  expect(applyAppToolPolicy([sessionOnly], { appIds: [], mcpServers: {} })).toEqual([])
  expect(isDeferredTool(applyAppToolPolicy([sessionOnly], { appIds: ['global'], mcpServers: {} })[0]!)).toBe(false)
})
