import { afterEach, beforeEach, expect, test } from 'bun:test'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseCommandOutputAsSettings } from './mdm/settings.js'
import { parseSettingsFile, updateSettingsForSource } from './settings.js'
import { resetSettingsCache } from './settingsCache.js'

let directory: string
let file: string
let previousDirectory: string | undefined

beforeEach(() => {
  previousDirectory = process.env.MOSS_CONFIG_DIR
  directory = mkdtempSync(join(tmpdir(), 'moss-hook-settings-'))
  process.env.MOSS_CONFIG_DIR = directory
  file = join(directory, 'settings.json')
  resetSettingsCache()
})

afterEach(() => {
  if (previousDirectory === undefined) delete process.env.MOSS_CONFIG_DIR
  else process.env.MOSS_CONFIG_DIR = previousDirectory
  resetSettingsCache()
  rmSync(directory, { recursive: true, force: true })
})

test('future events do not discard sibling settings, including after a cache reset or a write', () => {
  const matchers = [{ hooks: [{ type: 'command' as const, command: 'echo ok' }] }]
  const raw = { model: 'example', hooks: { FutureEvent: matchers, SessionStart: matchers } }
  const content = JSON.stringify(raw)
  writeFileSync(file, content)
  for (let attempt = 0; attempt < 2; attempt++) {
    const { settings, errors } = parseSettingsFile(file)
    expect(settings).toEqual({ model: 'example', hooks: { SessionStart: matchers } })
    expect(errors).toHaveLength(1)
    expect(errors[0]).toMatchObject({ file, path: 'hooks.FutureEvent', severity: 'warning', preserveOnWrite: true })
    resetSettingsCache()
  }
  expect(readFileSync(file, 'utf8')).toBe(content)
  expect(updateSettingsForSource('userSettings', { language: 'Gaelic' }).error).toBeNull()
  expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({ ...raw, language: 'Gaelic' })
  expect(parseSettingsFile(file).settings?.language).toBe('Gaelic')
})

test('an all-unknown hook map disappears only from the effective settings', () => {
  const content = JSON.stringify({ hooks: { FutureA: [], 'Future\nB': 'unknown', 'Team👩‍💻': [] } })
  writeFileSync(file, content)
  const parsed = parseSettingsFile(file)
  expect(parsed.settings).toEqual({})
  expect(parsed.errors.map(issue => issue.path)).toEqual(['hooks.FutureA', 'hooks.Future␤B', 'hooks.Team👩‍💻'])
  expect(parsed).toEqual(parseCommandOutputAsSettings(content, file))
  expect(readFileSync(file, 'utf8')).toBe(content)
})

test('an unsupported configuration containing a guard remains invalid', () => {
  const content = JSON.stringify({ hooks: { FutureEvent: { PermissionRequest: 'invalid' } } })
  writeFileSync(file, content)
  const parsed = parseSettingsFile(file)
  expect(parsed.settings).toBeNull()
  expect(parsed.errors.some(error => error.severity !== 'warning')).toBe(true)
})

test('an explicit settings replacement still removes omitted events', () => {
  writeFileSync(file, JSON.stringify({ hooks: { FutureEvent: [] } }))
  expect(updateSettingsForSource('userSettings', { language: 'Gaelic' }, { replace: true }).error).toBeNull()
  expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({ language: 'Gaelic' })
})

test('salvages malformed ordinary matchers and entries in order and preserves them on writes', () => {
  const first = { type: 'command' as const, command: 'echo first' }
  const second = { type: 'command' as const, command: 'echo second' }
  const raw = { model: 'example', hooks: { UserPromptSubmit: [
    null, { hooks: [first, { type: 'future' }, second] }, { matcher: 7, hooks: [] },
  ] } }
  writeFileSync(file, JSON.stringify(raw))
  const { settings, errors } = parseSettingsFile(file)
  expect(settings?.hooks).toEqual({ UserPromptSubmit: [{ hooks: [first, second] }] })
  expect(errors.map(error => error.path)).toEqual([
    'hooks.UserPromptSubmit.0', 'hooks.UserPromptSubmit.1.hooks.1.type', 'hooks.UserPromptSubmit.2',
  ])
  expect(errors.every(error => error.severity === 'warning' && error.preserveOnWrite)).toBe(true)
  expect(updateSettingsForSource('userSettings', { language: 'Gaelic' }).error).toBeNull()
  expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({ ...raw, language: 'Gaelic' })
})

test('drops a malformed hooks field or null event on write, but preserves other rejected event values', () => {
  for (const [hooks, retained] of [
    [null, undefined], [[], undefined], ['bad', undefined], [{ SessionEnd: null }, undefined],
    [{ SessionEnd: 'bad' }, { SessionEnd: 'bad' }],
  ] as const) {
    resetSettingsCache()
    writeFileSync(file, JSON.stringify({ hooks, model: 'example' }))
    const parsed = parseSettingsFile(file)
    expect(parsed.settings).toEqual({ model: 'example' })
    expect(parsed.errors).toHaveLength(1)
    expect(updateSettingsForSource('userSettings', { language: 'Gaelic' }).error).toBeNull()
    expect(JSON.parse(readFileSync(file, 'utf8')).hooks).toEqual(retained)
  }
})

test('keeps malformed approval hooks under strict validation while processing ordinary events', () => {
  const raw = { hooks: { PermissionRequest: [{ hooks: [null] }], Stop: 'bad' } }
  writeFileSync(file, JSON.stringify(raw))
  const parsed = parseSettingsFile(file)
  expect(parsed.settings).toBeNull()
  expect(parsed.errors.some(issue => issue.severity !== 'warning')).toBe(true)
})
