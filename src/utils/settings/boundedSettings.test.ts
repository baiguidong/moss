import { afterEach, beforeEach, expect, test } from 'bun:test'
import { lstatSync, mkdtempSync, unlinkSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseSettingsFile, updateSettingsForSource } from './settings.js'
import { resetSettingsCache } from './settingsCache.js'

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
