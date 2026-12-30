import { afterEach, beforeEach, expect, spyOn, test } from 'bun:test'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { fileURLToPath } from 'node:url'
import { lstatSync, mkdtempSync, unlinkSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseSettingsFile, updateSettingsForSource } from './settings.js'
import { formatPrintSettingsErrors } from './printSettingsErrors.js'
import { resetSettingsCache } from './settingsCache.js'
import * as lockfile from '../lockfile.js'

let directory: string
let file: string
let previousDirectory: string | undefined

beforeEach(() => {
  previousDirectory = process.env.MOSS_CONFIG_DIR
  directory = mkdtempSync(join(tmpdir(), 'moss-bounded-settings-'))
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

test.skipIf(process.platform !== 'win32')('cold concurrent Windows writers retain all permission rules', async () => {
  writeFileSync(file, JSON.stringify({ language: 'English' }))
  const script = `
    import { existsSync, writeFileSync } from 'node:fs'
    import { join } from 'node:path'
    import { updateSettingsForSource } from './settings.ts'
    const { MOSS_CONFIG_DIR: dir, WRITER_ID: id } = process.env
    writeFileSync(join(dir, id), '')
    while (![0,1,2,3,4].every(n => existsSync(join(dir, String(n))))) await Bun.sleep(10)
    const { error } = updateSettingsForSource('userSettings', current => ({
      permissions: { allow: [...(current.permissions?.allow ?? []), 'Read(./' + id + '.txt)'] }
    }))
    if (error) throw error
  `
  const results = await Promise.allSettled([0, 1, 2, 3, 4].map(id =>
    promisify(execFile)(process.execPath, ['-e', script], {
      cwd: fileURLToPath(new URL('.', import.meta.url)),
      env: { ...process.env, WRITER_ID: String(id) },
      timeout: 20000,
      windowsHide: true,
    })
  ))
  for (const result of results) if (result.status === 'rejected') throw result.reason
  const saved = JSON.parse(readFileSync(file, 'utf8'))
  expect(saved.language).toBe('English')
  expect(saved.permissions.allow.sort()).toEqual([0, 1, 2, 3, 4].map(id => 'Read(./' + id + '.txt)'))
}, 25000)

test.skipIf(process.platform !== 'win32')('Windows retries temporary lock directory contention before merging settings', () => {
  const original = '{"language":"English"}'
  writeFileSync(file, original)
  const blocked = () => {
    throw Object.assign(new Error('lock pending deletion'), {
      code: 'EPERM', syscall: 'mkdir', path: file + '.lock',
    })
  }
  const realLock = lockfile.lockSync
  const lock = spyOn(lockfile, 'lockSync').mockImplementationOnce(blocked).mockImplementation(realLock)
  try {
    const result = updateSettingsForSource('userSettings', { permissions: { allow: ['Read(./sample.txt)'] } })
    expect(result.error).toBeNull()
    expect(lock).toHaveBeenCalledTimes(2)
    expect(JSON.parse(readFileSync(file, 'utf8'))).toMatchObject({
      language: 'English', permissions: { allow: ['Read(./sample.txt)'] },
    })
    const saved = readFileSync(file, 'utf8')
    lock.mockClear().mockImplementation(blocked)
    expect(updateSettingsForSource('userSettings', { language: 'Spanish' }).error).not.toBeNull()
    expect(lock).toHaveBeenCalledTimes(4)
    expect(readFileSync(file, 'utf8')).toBe(saved)
    lock.mockClear().mockImplementation(() => {
      throw Object.assign(new Error('read denied'), { code: 'EPERM', syscall: 'read' })
    })
    expect(updateSettingsForSource('userSettings', { language: 'Spanish' }).error).not.toBeNull()
    expect(lock).toHaveBeenCalledTimes(1)
    expect(readFileSync(file, 'utf8')).toBe(saved)
  } finally {
    lock.mockRestore()
  }
})

test('settings never merge without the file lock and release it on error or a no-op', () => {
  const original = '{"language":"English"}'
  writeFileSync(file, original)
  const release = lockfile.lockSync(file)
  try {
    expect(updateSettingsForSource('userSettings', { language: 'Spanish' }).error).not.toBeNull()
    expect(readFileSync(file, 'utf8')).toBe(original)
  } finally {
    release()
  }
  expect(updateSettingsForSource('userSettings', () => { throw new Error('cancel') }).error).not.toBeNull()
  expect(updateSettingsForSource('userSettings', () => null).error).toBeNull()
  expect(updateSettingsForSource('userSettings', { language: 'Spanish' }).error).toBeNull()
  expect(JSON.parse(readFileSync(file, 'utf8')).language).toBe('Spanish')
})

test('settings keep scalars at depth 64 and skip deeper containers', () => {
  const atLimit = '{"value":42,"next":{"x":1},"empty":{"nested":{}}}'
  const json = '{"extra":' + '{"n":'.repeat(62) + atLimit + '}'.repeat(62) + '}'
  writeFileSync(file, json)
  const { settings, errors } = parseSettingsFile(file)
  let current = settings?.extra
  for (let i = 0; i < 62; i++) current = (current as { n: unknown }).n
  expect(current).toEqual({ value: 42, next: null })
  expect(errors).toHaveLength(1)
  expect(errors[0]).toMatchObject({ file, severity: 'warning', path: 'extra.n.n.n.n.n.…' })
  expect(formatPrintSettingsErrors(errors)).toContain('64 levels')
  expect(readFileSync(file, 'utf8')).toBe(json)
})

test('deep arrays keep their positions and leave sibling permission rules active', () => {
  const nested = '['.repeat(10000) + '1' + ']'.repeat(10000)
  const json = '{"extra":' + nested + ',"permissions":{"deny":["Write"]}}'
  writeFileSync(file, json)
  const { settings, errors } = parseSettingsFile(file)
  expect(settings?.permissions?.deny).toEqual(['Write'])
  expect(JSON.stringify(settings?.extra)).toBe('['.repeat(63) + 'null' + ']'.repeat(63))
  expect(errors).toHaveLength(1)
  settings?.permissions?.deny?.pop()
  expect(parseSettingsFile(file).settings?.permissions?.deny).toEqual(['Write'])
  resetSettingsCache()
  expect(parseSettingsFile(file).errors).toEqual(errors)
})

test('saving another setting drops deep values but keeps unrelated raw fields', () => {
  const nested = '['.repeat(10000) + '1' + ']'.repeat(10000)
  for (const fields of [{ other: true }, { thinkingMode: 'retired' }]) {
    const sibling = { ...fields, permissions: { deny: ['Write'] } }
    const json = '{"extra":' + nested + ',' + JSON.stringify(sibling).slice(1)
    writeFileSync(file, json)
    resetSettingsCache()
    const warning = formatPrintSettingsErrors(parseSettingsFile(file).errors)
    expect(warning).toContain('save')
    expect(readFileSync(file, 'utf8')).toBe(json)
    const update = { language: 'English' }
    expect(updateSettingsForSource('userSettings', update).error).toBeNull()
    const extra = JSON.parse('['.repeat(63) + 'null' + ']'.repeat(63))
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({ ...sibling, ...update, extra })
    expect(formatPrintSettingsErrors(parseSettingsFile(file).errors)).toBe('')
  }
})

test('accepts 64 container levels including the root without warnings', () => {
  const json = '{"extra":' + '['.repeat(63) + '1' + ']'.repeat(63) + '}'
  writeFileSync(file, json)
  expect(parseSettingsFile(file)).toEqual({ settings: JSON.parse(json), errors: [] })
})

test('accepts the byte limit and leaves an oversized file untouched on update', () => {
  const json = '{"language":"Gaelic"}'.padEnd(2 * 1024 * 1024)
  writeFileSync(file, json)
  expect(parseSettingsFile(file).settings?.language).toBe('Gaelic')
  writeFileSync(file, json + ' ')
  resetSettingsCache()
  expect(parseSettingsFile(file).settings).toBeNull()
  expect(updateSettingsForSource('userSettings', { language: 'English' }).error).not.toBeNull()
  expect(readFileSync(file, 'utf8')).toBe(json + ' ')
})

test.skipIf(process.platform === 'win32')('a settings file replaced by a pipe cannot block or be overwritten', () => {
  writeFileSync(file, '{}')
  expect(parseSettingsFile(file).settings).toEqual({})
  unlinkSync(file)
  expect(Bun.spawnSync(['mkfifo', file]).exitCode).toBe(0)
  resetSettingsCache()
  expect(parseSettingsFile(file).settings).toBeNull()
  expect(updateSettingsForSource('userSettings', { language: 'English' }).error).not.toBeNull()
  expect(lstatSync(file).isFIFO()).toBe(true)
})
