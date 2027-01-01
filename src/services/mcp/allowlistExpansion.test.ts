import { expect, test } from 'bun:test'
import { getInitialSettings } from '../../utils/settings/settings.js'
import { getMcpPolicyBlockReason } from './config.js'

test('MCP allowlist resolves configured URL and argument variables without overriding denials', () => {
  const settings = getInitialSettings()
  const saved = { ...settings }
  const previous = process.env.MOSS_FIXTURE_ALLOWED_PATH
  const url = 'https://example.org/${MOSS_FIXTURE_ALLOWED_PATH}'
  const command = ['node', '${MOSS_FIXTURE_ALLOWED_PATH}']
  const remote = { type: 'http', url: 'https://example.org/allowed', scope: 'project' } as const
  const local = { command: 'node', args: ['allowed'], scope: 'local' as const }
  try {
    settings.allowedMcpServers = [{ serverUrl: url }, { serverCommand: command }]
    settings.deniedMcpServers = []
    process.env.MOSS_FIXTURE_ALLOWED_PATH = 'allowed'
    expect(getMcpPolicyBlockReason('remote', remote)).toBeNull()
    expect(getMcpPolicyBlockReason('local', local)).toBeNull()
    expect(getMcpPolicyBlockReason('local', { ...local, args: ['allowed', 'extra'] })).toBeTruthy()
    settings.deniedMcpServers = [{ serverName: 'local' }, { serverUrl: url }]
    expect(getMcpPolicyBlockReason('local', local)).toBeTruthy()
    expect(getMcpPolicyBlockReason('remote', remote)).toBeTruthy()
    settings.deniedMcpServers = []
    process.env.MOSS_FIXTURE_ALLOWED_PATH = 'other'
    expect(getMcpPolicyBlockReason('local', local)).toBeTruthy()
    expect(getMcpPolicyBlockReason('remote', remote)).toBeTruthy()
    delete process.env.MOSS_FIXTURE_ALLOWED_PATH
    expect(getMcpPolicyBlockReason('remote', { ...remote, url })).toBeTruthy()
    expect(getMcpPolicyBlockReason('local', { ...local, args: command.slice(1) })).toBeTruthy()
    expect(settings.allowedMcpServers).toEqual([{ serverUrl: url }, { serverCommand: command }])
    settings.allowedMcpServers = [
      { serverUrl: 'https://example.org/${MOSS_FIXTURE_ALLOWED_PATH:-allowed}' },
      { serverCommand: ['node', '${MOSS_FIXTURE_ALLOWED_PATH:-allowed}'] },
    ]
    expect(getMcpPolicyBlockReason('remote', remote)).toBeNull()
    expect(getMcpPolicyBlockReason('local', local)).toBeNull()
  } finally {
    delete settings.allowedMcpServers
    delete settings.deniedMcpServers
    Object.assign(settings, saved)
    if (previous === undefined) delete process.env.MOSS_FIXTURE_ALLOWED_PATH
    else process.env.MOSS_FIXTURE_ALLOWED_PATH = previous
  }
})
