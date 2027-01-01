import { expect, test } from 'bun:test'
import { execFileSync } from 'node:child_process'
import { getAllowedSettingSources, setAllowedSettingSources } from '../../bootstrap/state.js'
import {
  buildInheritedCliFlags,
  getInheritedTeammatePermissionMode,
} from './spawnUtils.js'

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

test('in-process teammates inherit the leader permission mode', () => {
  expect(getInheritedTeammatePermissionMode('bypassPermissions')).toBe('bypassPermissions')
  expect(getInheritedTeammatePermissionMode('acceptEdits')).toBe('acceptEdits')
  expect(getInheritedTeammatePermissionMode('bypassPermissions', true)).toBe('plan')
  expect(getInheritedTeammatePermissionMode('bubble')).toBe('default')
  expect(getInheritedTeammatePermissionMode(undefined)).toBe('default')
})

test.skipIf(process.platform === 'win32')('pane launch preserves excluded tools and argument boundaries', () => {
  const denied = ['Write', 'Bash(git push:*)', "Read(./a'b)", 'Agent(worker)']
  const flags = buildInheritedCliFlags({ disallowedTools: denied })
  const argv = execFileSync('/bin/sh', ['-c', `printf '%s\\0' ${flags}`], { encoding: 'utf8' }).split('\0')
  const start = argv.indexOf('--disallowedTools')
  expect(start).toBeGreaterThanOrEqual(0)
  expect(argv.slice(start + 1, start + 1 + denied.length)).toEqual(denied)
  expect(buildInheritedCliFlags({ disallowedTools: [] })).not.toContain('--disallowedTools')
})
