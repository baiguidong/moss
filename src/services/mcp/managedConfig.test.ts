import { expect, spyOn, test } from 'bun:test'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { getCurrentProjectConfig } from '../../utils/config.js'
import { getFsImplementation } from '../../utils/fsOperations.js'
import { getManagedFilePath } from '../../utils/settings/managedPath.js'
import { getInitialSettings } from '../../utils/settings/settings.js'
import {
  doesEnterpriseMcpConfigExist,
  getAllMcpConfigs,
  getMcpConfigByName,
  getMcpPolicyBlockReason,
  getMcpReconnectBlockReason,
  parseMcpConfigFromFilePath,
} from './config.js'

test('reconnect requires an explicit enable and gives managed policy priority', () => {
  const project = getCurrentProjectConfig()
  const disabled = project.disabledMcpServers
  const settings = getInitialSettings()
  const denied = settings.deniedMcpServers
  const config = { command: 'fixture', args: [], scope: 'local' as const }
  try {
    project.disabledMcpServers = ['fixture']
    expect(getMcpReconnectBlockReason('fixture', config)).toContain('mcp_toggle')
    expect(getMcpPolicyBlockReason('fixture', config)).toBeNull()
    settings.deniedMcpServers = [{ serverName: 'fixture' }]
    expect(getMcpReconnectBlockReason('fixture', config)).toContain('managed policy')
    settings.deniedMcpServers = []
    project.disabledMcpServers = []
    expect(getMcpReconnectBlockReason('fixture', config)).toBeNull()
  } finally {
    if (disabled === undefined) delete project.disabledMcpServers
    else project.disabledMcpServers = disabled
    if (denied === undefined) delete settings.deniedMcpServers
    else settings.deniedMcpServers = denied
  }
})

test('reconnect rechecks current policy for settings servers only', () => {
  const settings = getInitialSettings()
  const snapshot = { ...settings }
  const config = { command: 'fixture', args: [], scope: 'local' as const }
  try {
    settings.allowedMcpServers = [{ serverName: 'fixture' }]
    settings.deniedMcpServers = []
    expect(getMcpPolicyBlockReason('fixture', config)).toBeNull()
    settings.deniedMcpServers = [{ serverName: 'fixture' }]
    for (const scope of ['project', 'user', 'local', 'enterprise'] as const) {
      expect(getMcpPolicyBlockReason('fixture', { ...config, scope })).toContain('managed policy')
    }
    expect(getMcpPolicyBlockReason('fixture', { ...config, scope: 'dynamic' })).toBeNull()
    settings.deniedMcpServers = []
    settings.allowedMcpServers = []
    expect(getMcpPolicyBlockReason('fixture', config)).toContain('managed policy')
    settings.allowedMcpServers = [{ serverName: 'fixture' }]
    expect(getMcpPolicyBlockReason('fixture', config)).toBeNull()
  } finally {
    delete settings.allowedMcpServers
    delete settings.deniedMcpServers
    Object.assign(settings, snapshot)
  }
})

test('broken managed MCP files retain exclusive control and warn once', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'moss-policy-'))
  const file = join(dir, 'managed-mcp.json')
  const previous = getManagedFilePath.cache.get(undefined)
  const project = getCurrentProjectConfig()
  const original = project.mcpServers
  const warnings = spyOn(process.stderr, 'write').mockImplementation(() => true)
  try {
    getManagedFilePath.cache.set(undefined, dir)
    project.mcpServers = { localfixture: { command: 'fixture', args: [] } }
    const desktop = { embedded: { command: 'fixture', args: [], scope: 'dynamic' as const } }
    doesEnterpriseMcpConfigExist.cache.clear?.()
    expect(doesEnterpriseMcpConfigExist()).toBe(false)
    expect(getMcpConfigByName('localfixture')?.scope).toBe('local')
    expect((await getAllMcpConfigs(desktop)).servers.embedded).toEqual(desktop.embedded)
    for (const content of ['{', '', '[]']) {
      await writeFile(file, content)
      warnings.mockClear()
      doesEnterpriseMcpConfigExist.cache.clear?.()
      expect(doesEnterpriseMcpConfigExist()).toBe(true)
      expect(getMcpConfigByName('localfixture')).toBeNull()
      expect((await getAllMcpConfigs(desktop)).servers).toEqual({})
      expect(warnings.mock.calls.filter(([s]) => String(s).includes('exclusive control'))).toHaveLength(1)
    }
    await writeFile(file, JSON.stringify({ mcpServers: project.mcpServers }))
    doesEnterpriseMcpConfigExist.cache.clear?.()
    expect(getMcpConfigByName('localfixture')?.scope).toBe('enterprise')
  } finally {
    warnings.mockRestore()
    if (previous === undefined) getManagedFilePath.cache.delete(undefined)
    else getManagedFilePath.cache.set(undefined, previous)
    doesEnterpriseMcpConfigExist.cache.clear?.()
    if (original === undefined) delete project.mcpServers
    else project.mcpServers = original
    await rm(dir, { recursive: true, force: true })
  }
})

test('managed MCP discovery distinguishes inaccessible ancestors from failed reads', () => {
  const fs = getFsImplementation()
  const options = { filePath: 'managed-mcp.json', expandVars: true, scope: 'enterprise' } as const
  const stat = spyOn(fs, 'statSync')
  try {
    for (const [code, syscall, present] of [
      ['ENOENT', 'stat', false],
      ['ENOTDIR', 'stat', false],
      ['EACCES', 'stat', process.platform === 'win32'],
      ['EACCES', 'open', true],
      ['EPERM', 'stat', true],
      ['EIO', 'read', true],
    ] as const) {
      stat.mockImplementationOnce(() => { throw Object.assign(new Error(code), { code, syscall }) })
      expect(parseMcpConfigFromFilePath(options).present).toBe(present)
    }
  } finally {
    stat.mockRestore()
  }
})
