import { afterEach, beforeEach, expect, test } from 'bun:test'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { findConfigBackup } from './configBackup.js'

let root: string
let file: string
let backups: string

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'moss-config-recovery-'))
  file = join(root, 'moss.json')
  backups = join(root, 'backups')
  mkdirSync(backups)
})

afterEach(() => rmSync(root, { recursive: true, force: true }))

function backup(stamp: string, content: string, dir = backups) {
  const path = join(dir, 'moss.json.backup.' + stamp)
  writeFileSync(path, content)
  return path
}

test('prefers a snapshot with saved state over newer blank and damaged files', () => {
  const saved = backup('100', '{"projects":{"repo":{}}}')
  backup('200', '{"other":"user preference"}')
  backup('300', '{"oauthAccount":null}')
  backup('400', '{"projects":')
  backup('500', ' \0\r\n')
  backup('600', '{}')
  backup('newest', '{"numStartups":8}')
  expect(findConfigBackup(file, backups)).toBe(saved)
})

test('ranks account metadata, other settings and partial copies when no snapshot has saved state', () => {
  const partial = backup('300', '{"numStartups":')
  expect(findConfigBackup(file, backups)).toBe(partial)
  const settings = backup('200', '{"other":"yes"}')
  expect(findConfigBackup(file, backups)).toBe(settings)
  const account = backup('100', '{"oauthAccount":null}')
  expect(findConfigBackup(file, backups)).toBe(account)
})

test('scans legacy paths only when the new directory has no candidate', () => {
  backup('300', '{}')
  backup('400', ' \0')
  mkdirSync(join(backups, 'moss.json.backup.500'))
  expect(findConfigBackup(file, backups)).toBeNull()
  writeFileSync(file + '.backup', '{"projects":{"old":{}}}')
  expect(findConfigBackup(file, backups)).toBe(file + '.backup')
  const stamped = backup('200', '{"projects":{"older":{}}}', root)
  expect(findConfigBackup(file, backups)).toBe(stamped)
  const local = backup('100', '{"field":true}')
  expect(findConfigBackup(file, backups)).toBe(local)
})

test('keeps a nonblank copy reaching the read limit as a candidate without parsing the prefix', () => {
  backup('100', '{"numStartups":1}')
  const full = backup('200', '{"data":"' + 'a'.repeat(8 * 1024 * 1024) + '"}')
  expect(findConfigBackup(file, backups)).toBe(full)
})
