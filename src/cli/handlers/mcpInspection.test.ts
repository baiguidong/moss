import { expect, test } from 'bun:test'
import { displayValue, healthIssue, projectApproval, singleLine } from './mcpInspection.js'

test('MCP display preserves variable names without showing defaults', () => {
  expect(singleLine('${NAME:-value} ${other%prefix}')).toBe('${NAME} ${other%prefix}')
})

test('health details are single-line, deduplicated and redact configured values', () => {
  const server = { scope: 'local', type: 'stdio', command: 'node', args: [], env: { TOKEN: 'fixture-secret' } } as const
  expect(healthIssue('ENOENT: ENOENT: failed\nfixture-secret', { ...server, args: [] }))
    .toBe('ENOENT: failed [REDACTED]')
})

test('sensitive header and environment names are masked without hiding ordinary values', () => {
  for (const key of ['Authorization', 'X-API-Key', 'cookie', 'TOKEN', 'SESSION_ID', 'DB_PASSWORD', 'privateKey', 'CLIENT_SECRET']) {
    expect(displayValue(key, 'demo')).toBe('[REDACTED]')
  }
  expect(displayValue('DEBUG', 'debug')).toBe('debug')
  expect(displayValue('X-Trace', '${VAR}')).toBe('${VAR}')
})

test('health checks require explicit approval from a trusted source', () => {
  const repo = { enableAllProjectMcpServers: true }
  const user = { enabledMcpjsonServers: ['fixture'] }
  const rejected = { disabledMcpjsonServers: ['fixture'] }
  expect(projectApproval('fixture', [], false, repo)).toBe('pending')
  expect(projectApproval('fixture', [], true, {})).toBe('pending')
  expect(projectApproval('fixture', [], true, repo)).toBe('approved')
  expect(projectApproval('fixture', [user], false, {})).toBe('approved')
  expect(projectApproval('fixture', [user, rejected], true, repo)).toBe('rejected')
})
