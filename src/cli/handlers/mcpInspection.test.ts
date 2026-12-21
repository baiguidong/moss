import { expect, test } from 'bun:test'
import { projectApproval } from './mcpInspection.js'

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
