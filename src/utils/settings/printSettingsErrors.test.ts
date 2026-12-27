import { expect, test } from 'bun:test'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { getRejectedSandboxSettings, parseSettingsFile } from './settings.js'
import { formatPrintSettingsErrors } from './printSettingsErrors.js'

test('a rejected settings file retains explicit sandbox intent across cached reads', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'moss-sandbox-settings-'))
  try {
    const file = join(dir, 'settings.json')
    await writeFile(file, JSON.stringify({ sandbox: { enabled: true }, permissions: { allow: 2 } }))
    expect(parseSettingsFile(file).settings).toBeNull()
    expect(getRejectedSandboxSettings(file, null)).toEqual({ required: true, field: 'permissions.allow' })
    const inline = (sandbox: unknown) =>
      getRejectedSandboxSettings(undefined, { sandbox, permissions: { allow: 2 } })
    expect(inline({ enabled: true, failIfUnavailable: false })?.required).toBe(false)
    expect(inline({ enabled: true, failIfUnavailable: 'false' })?.required).toBe(true)
    expect(inline({ enabled: 'true' })?.required).toBe(true)
    expect(inline({ enabled: false })).toBeUndefined()
    expect(inline({ enabled: null })).toBeUndefined()
    expect(inline({})).toBeUndefined()
    expect(inline([])?.required).toBe(true)
    expect(getRejectedSandboxSettings(undefined, { sandbox: { enabled: true } })).toBeUndefined()
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('print mode distinguishes skipped entries from rejected files', () => {
  const issue = { file: 'a.json', path: 'permissions.allow', message: 'Skipped entry' }
  const text = formatPrintSettingsErrors([
    issue,
    { file: 'a.json', path: 'language', message: 'Expected string', fileRejected: true },
    { ...issue, file: 'b.json', message: 'bad\nentry' },
    { ...issue, file: 'c.json', severity: 'warning' },
  ])
  expect(text).toContain('a.json (language)')
  expect(text).not.toContain('Skipped entry')
  expect(text).toContain('b.json (permissions.allow)')
  expect(text).not.toContain('bad\nentry')
  expect(text).not.toContain('c.json')
  expect(formatPrintSettingsErrors([])).toBe('')
})

test('print mode caps diagnostics per source', () => {
  const issues = Array.from({ length: 15 }, (_, i) => ({
    file: 'first', path: 'permissions.deny', message: 'invalid ' + i,
  }))
  const text = formatPrintSettingsErrors([...issues, { ...issues[0]!, file: 'second' }])
  expect(text).toContain('invalid 9')
  expect(text).not.toContain('invalid 10')
  expect(text).toContain('5 more in first')
  expect(text).toContain('second (permissions.deny)')
})
