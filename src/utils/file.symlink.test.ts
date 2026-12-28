import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, readlinkSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { writeFileSyncAndFlush_DEPRECATED } from './file.js'

test('a relative file link resolves from the physical settings directory', {
  skip: process.platform === 'win32',
}, () => {
  const root = mkdtempSync(join(tmpdir(), 'moss-settings-links-'))
  try {
    const real = join(root, 'actual', 'config')
    const alias = join(root, 'config')
    const other = join(root, 'settings.json')
    const target = join(root, 'actual', 'settings.json')
    const file = join(alias, 'settings.json')
    mkdirSync(real, { recursive: true })
    symlinkSync(real, alias)
    symlinkSync('../settings.json', file)
    writeFileSync(other, 'untouched')
    for (const value of ['first', 'changed']) {
      writeFileSyncAndFlush_DEPRECATED(file, value)
      assert.equal(readFileSync(target, 'utf8'), value)
      assert.equal(readFileSync(other, 'utf8'), 'untouched')
      assert.equal(readlinkSync(file), '../settings.json')
    }
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
