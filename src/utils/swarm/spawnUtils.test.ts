import { expect, test } from 'bun:test'
import { getAllowedSettingSources, setAllowedSettingSources } from '../../bootstrap/state.js'
import { buildInheritedCliFlags } from './spawnUtils.js'

test('pane arguments preserve the active settings subset, effort, and manual mode', () => {
  const before = getAllowedSettingSources()
  try {
    setAllowedSettingSources(['projectSettings', 'policySettings', 'flagSettings'])
    const flags = buildInheritedCliFlags({ permissionMode: 'default', effort: 'low', model: 'teammate' })
    expect(flags).toContain('--permission-mode default')
    expect(flags).toContain('--effort low')
    expect(flags).toContain('--setting-sources=project')
    expect(flags).toContain('--model teammate')
    expect(flags.match(/--model\b/g)).toHaveLength(1)
    setAllowedSettingSources([])
    expect(buildInheritedCliFlags()).toMatch(/--setting-sources=( |$)/)
    setAllowedSettingSources(['userSettings', 'localSettings'])
    expect(buildInheritedCliFlags({ effort: 'high' })).toContain('--setting-sources=user,local')
  } finally {
    setAllowedSettingSources(before)
  }
})

test('planned panes do not inherit auto-approval and unset effort remains unset', () => {
  const flags = buildInheritedCliFlags({ permissionMode: 'bypassPermissions', planModeRequired: true })
  expect(flags).not.toContain('--dangerously-skip-permissions')
  expect(flags).not.toContain('--permission-mode')
  expect(flags).not.toContain('--effort')
})
