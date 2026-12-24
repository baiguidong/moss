import { afterEach, beforeEach, expect, test } from 'bun:test'
import { mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { getSettingsForSource } from '../settings/settings.js'
import { discardSessionSettingsCache, resetSettingsCache } from '../settings/settingsCache.js'
import { runWithSessionIdContext } from '../sessionIdContext.js'
import type { SessionId } from '../../types/ids.js'
import { persistPermissionUpdates } from './PermissionUpdate.js'
import { addPermissionRulesToSettings, deletePermissionRuleFromSettings } from './permissionsLoader.js'

const source = 'userSettings'
const rule = { toolName: 'Bash', ruleContent: 'echo hello' }
const original = {
  language: 'English',
  permissions: { allow: ['Read'], additionalDirectories: ['/old'] },
}
let previous: string | undefined
let directory: string
let file: string

beforeEach(() => {
  previous = process.env.MOSS_CONFIG_DIR
  directory = mkdtempSync(join(tmpdir(), 'moss-permission-save-'))
  process.env.MOSS_CONFIG_DIR = directory
  file = join(directory, 'settings.json')
  resetSettingsCache()
  writeFileSync(file, JSON.stringify(original))
  expect(getSettingsForSource(source)).toEqual(original)
})

afterEach(() => {
  if (previous === undefined) delete process.env.MOSS_CONFIG_DIR
  else process.env.MOSS_CONFIG_DIR = previous
  resetSettingsCache()
  rmSync(directory, { recursive: true, force: true })
})

function appendRule() {
  return addPermissionRulesToSettings({ ruleBehavior: 'allow', ruleValues: [rule] }, source)
}

test('remembering a rule does not restore externally revoked access', () => {
  const latest = { language: 'German', extra: 42, permissions: { allow: ['Glob'], deny: ['Write'] } }
  writeFileSync(file, JSON.stringify(latest))
  expect(appendRule()).toBe(true)
  expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({
    ...latest,
    permissions: { ...latest.permissions, allow: ['Glob', 'Bash(echo hello)'] },
  })
})

test('duplicate adds and missing deletes leave the external file intact', () => {
  const text = '{"permissions":{"allow":["Bash(echo hello)"]}}'
  writeFileSync(file, text)
  expect(appendRule()).toBe(true)
  expect(deletePermissionRuleFromSettings({
    source, ruleBehavior: 'allow', ruleValue: { toolName: 'Read' },
  })).toBe(false)
  expect(readFileSync(file, 'utf8')).toBe(text)
})

test('deleting a rule uses the new file and matches legacy spellings', () => {
  writeFileSync(file, '{"permissions":{"deny":["Read","KillShell"]}}')
  expect(deletePermissionRuleFromSettings({
    source, ruleBehavior: 'deny', ruleValue: { toolName: 'TaskStop' },
  })).toBe(true)
  expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({ permissions: { deny: ['Read'] } })
})

test('incremental removals and directory updates use current disk values', () => {
  for (const type of ['removeRules', 'addDirectories', 'removeDirectories'] as const) {
    const permissions = { allow: ['Glob', 'Bash(echo hello)'], additionalDirectories: ['/new', '/docs'] }
    writeFileSync(file, JSON.stringify({ permissions }))
    persistPermissionUpdates([type === 'removeRules'
      ? { type, destination: source, behavior: 'allow', rules: [rule] }
      : { type, destination: source, directories: [type === 'addDirectories' ? '/extra' : '/docs'] }])
    if (type === 'removeRules') permissions.allow.pop()
    else if (type === 'addDirectories') permissions.additionalDirectories.push('/extra')
    else permissions.additionalDirectories.pop()
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({ permissions })
    resetSettingsCache()
    writeFileSync(file, JSON.stringify(original))
    getSettingsForSource(source)
  }
})

test('a removed file starts fresh, an empty file retains the last parse', () => {
  writeFileSync(file, '')
  expect(appendRule()).toBe(true)
  expect(getSettingsForSource(source)).toEqual({
    ...original,
    permissions: { ...original.permissions, allow: ['Read', 'Bash(echo hello)'] },
  })
  unlinkSync(file)
  expect(appendRule()).toBe(true)
  expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({ permissions: { allow: ['Bash(echo hello)'] } })
})

test('a failed write does not change a malformed file or cached settings', () => {
  for (const text of ['{', '[]', '{"permissions":{"allow":7}}']) {
    writeFileSync(file, text)
    expect(appendRule()).toBe(false)
    expect(readFileSync(file, 'utf8')).toBe(text)
    expect(getSettingsForSource(source)).toEqual(original)
  }
})

test('an explicit empty object clears old settings, unlike a blank file', () => {
  writeFileSync(file, '{}')
  expect(appendRule()).toBe(true)
  expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({ permissions: { allow: ['Bash(echo hello)'] } })
})

test('a no-op refreshes the current session without dropping other cached parses', () => {
  const other = 'permission-save-other' as SessionId
  const readOther = () => runWithSessionIdContext(other, undefined, () => getSettingsForSource(source))
  try {
    expect(readOther()).toEqual(original)
    const external = { permissions: { allow: ['Bash(echo hello)'] } }
    writeFileSync(file, JSON.stringify(external))
    expect(appendRule()).toBe(true)
    expect(getSettingsForSource(source)).toEqual(external)
    expect(readOther()).toEqual(original)
  } finally {
    discardSessionSettingsCache(other)
  }
})
