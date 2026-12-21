import { expect, test } from 'bun:test'
import { displayValue, projectApproval } from './mcpInspection.js'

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
