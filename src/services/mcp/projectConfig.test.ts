import { expect, test } from 'bun:test'
import { describeMcpConfigError, parseMcpConfig } from './config.js'
import { getMcpToolsCommandsAndResources } from './client.js'
import { inspectDesktopMcpServer } from './desktopProbe.js'

test('reserved desktop server cannot start via direct inspection or cached discovery', async () => {
  const server = { command: 'not-a-real-mcp-server', args: [], scope: 'dynamic' as const }
  await expect(inspectDesktopMcpServer('workspace', server)).rejects.toThrow(/Rename/)
  const attempts: unknown[] = []
  await getMcpToolsCommandsAndResources(result => attempts.push(result), { workspace: server })
  expect(attempts).toMatchObject([{
    client: { name: 'workspace', type: 'failed', error: expect.stringContaining('Rename') },
    tools: [], commands: [],
  }])
})

test('reserved workspace server warns without affecting siblings or source configuration', () => {
  const servers = Object.fromEntries(
    ['workspace', 'Workspace', 'workspace-extra'].map(name => [name, { command: 'node' }]),
  )
  for (const scope of ['project', 'user', 'local', 'dynamic'] as const) {
    const result = parseMcpConfig({
      scope, configObject: { mcpServers: servers }, expandVars: true, skipInvalidServers: true,
    })
    expect(Object.keys(result.config!.mcpServers)).toEqual(['Workspace', 'workspace-extra'])
    expect(result.errors[0]?.mcpErrorMetadata).toMatchObject({
      serverName: 'workspace', severity: 'warning', skipped: 'reserved_name',
    })
    expect(result.errors[0]?.message).toMatch(/rename/i)
    expect(servers.workspace).toBeDefined()
  }
})

test('configuration errors identify fields without repeating values', () => {
  expect(describeMcpConfigError([])).toContain('JSON object')
  expect(describeMcpConfigError({ url: 'demo' })).toContain('"type": "http"')
  expect(describeMcpConfigError({ command: 'demo', args: 'secret' })).toBe('args: expected array')
  expect(describeMcpConfigError({ command: 'demo', env: { a: 123 } })).toBe('env.a: expected string')
  expect(describeMcpConfigError({ type: 'http' })).toBe('url: expected string')
})
import { expandEnvVarsInString } from './envExpansion.js'

test('explicit CLI config keeps SDK servers and reports invalid siblings', () => {
  const options = { scope: 'dynamic' as const, expandVars: true, configObject: { mcpServers: {
    valid: { type: 'sdk', name: 'valid' }, missing: { url: 'https://example.test' }, invalid: { command: 123 },
  } } }
  expect(parseMcpConfig(options).config).toBeNull()
  const result = parseMcpConfig({ ...options, skipInvalidServers: true })
  expect(Object.keys(result.config!.mcpServers)).toEqual(['valid'])
  expect(result.errors.map(e => e.mcpErrorMetadata?.skipped)).toEqual(['url_missing_type', 'invalid_config'])
})

test('shell parameter operators survive MCP expansion without missing-variable warnings', () => {
  const shell = '${name%pattern} ${var#pattern}'
  expect(expandEnvVarsInString(shell)).toEqual({ expanded: shell, missingVars: [] })
  expect(expandEnvVarsInString('${MOSS_UNSET_FIXTURE_117:-x:-y}').expanded).toBe('x:-y')
  expect(expandEnvVarsInString('${MOSS_UNSET_FIXTURE_117}').missingVars).toEqual(['MOSS_UNSET_FIXTURE_117'])
})

test('project file warnings isolate invalid entries without relaxing managed validation', () => {
  const options = { expandVars: false, configObject: { mcpServers: {
    good: { command: 'node' }, bad: { command: 123 }, remote: { url: 'http://localhost' },
    sdk: { type: 'sdk', name: 'fixture' }, spaced: { command: 'node ' },
  } } }
  const { config, errors } = parseMcpConfig({ ...options, scope: 'project' })
  expect(Object.keys(config!.mcpServers)).toEqual(['good', 'spaced'])
  expect(errors.map(e => e.path)).toEqual(['mcpServers.bad', 'mcpServers.remote', 'mcpServers.sdk', 'mcpServers.spaced'])
  expect(errors[1]?.message).toContain('"type": "http"')
  expect(parseMcpConfig({ ...options, scope: 'enterprise' }).config).toBeNull()
  expect(parseMcpConfig({ ...options, scope: 'project', configObject: { servers: {} } }).config).toBeNull()
})
