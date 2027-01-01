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
  filterMcpServersByPolicy,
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

test('MCP denials expand URL and command variables without changing the original settings', () => {
  const settings = getInitialSettings()
  const saved = { ...settings }
  const original = process.env.MOSS_TEST_MCP_RULE
  try {
    const variable = '${MOSS_TEST_MCP_RULE}'
    settings.deniedMcpServers = [{ serverUrl: variable + '/mcp' }, { serverCommand: [variable, 'run'] }]
    process.env.MOSS_TEST_MCP_RULE = 'https://local.test'
    const remote = { type: 'http' as const, url: 'https://local.test/mcp', scope: 'project' as const }
    expect(getMcpPolicyBlockReason('server', remote)).toBeTruthy()
    process.env.MOSS_TEST_MCP_RULE = 'node'
    expect(getMcpPolicyBlockReason('server', remote)).toBeNull()
    expect(getMcpPolicyBlockReason('server', {
      type: 'stdio', command: 'node', args: ['run'], scope: 'project',
    })).toBeTruthy()
    expect(settings.deniedMcpServers[0]).toEqual({ serverUrl: variable + '/mcp' })
  } finally {
    delete settings.deniedMcpServers
    Object.assign(settings, saved)
    if (original === undefined) delete process.env.MOSS_TEST_MCP_RULE
    else process.env.MOSS_TEST_MCP_RULE = original
  }
})

test('MCP URL policies fold host case without folding paths or queries', () => {
  const settings = getInitialSettings()
  const snapshot = { ...settings }
  const blocked = (url: string) =>
    getMcpPolicyBlockReason('fixture', { type: 'http', url, scope: 'project' })
  try {
    settings.allowedMcpServers = [{ serverUrl: 'https://*.Example.org:*/API*' }]
    const url = 'https://Api.Example.ORG:8443/API?q=A'
    expect(blocked(url)).toBeNull()
    expect(blocked('https://other.org/a.Example.org:8443/API')).toBeTruthy()
    expect(blocked(url.replace('API', 'api'))).toBeTruthy()
    settings.deniedMcpServers = [{ serverUrl: '*://api.example.org:8443/API?q=A' }]
    expect(blocked(url)).toBeTruthy()
    expect(blocked(url.replace('q=A', 'q=a'))).toBeNull()
    expect(blocked(url.replace('8443', '8444'))).toBeNull()
    settings.deniedMcpServers = [{ serverUrl: '*://Api.EXAMPLE.org:*/API*' }]
    expect(blocked('https://api.example.org:8443/API')).toBeTruthy()
    settings.allowedMcpServers = [{ serverUrl: 'https://EXAMPLE.org:443/*' }]
    expect(blocked('https://example.org:443/API')).toBeNull()
    expect(blocked('https://user@example.org:443/API')).toBeTruthy()
    expect(blocked('https://other.org\\@example.org:443/API')).toBeTruthy()
  } finally {
    delete settings.allowedMcpServers
    delete settings.deniedMcpServers
    Object.assign(settings, snapshot)
  }
})

test('inline MCP servers are filtered by policy while SDK transport placeholders remain available', () => {
  const settings = getInitialSettings()
  const snapshot = { ...settings }
  try {
    settings.allowedMcpServers = [{ serverName: 'allowed' }]
    settings.deniedMcpServers = [{ serverName: 'blocked' }]
    const result = filterMcpServersByPolicy({
      allowed: { type: 'stdio', command: 'node', args: [] },
      blocked: { type: 'stdio', command: 'node', args: [] },
      sdk: { type: 'sdk', name: 'sdk' },
    })
    expect(Object.keys(result.allowed).sort()).toEqual(['allowed', 'sdk'])
    expect(result.blocked).toEqual(['blocked'])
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
