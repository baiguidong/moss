import assert from 'node:assert/strict'
import { test } from 'node:test'
import { lstat, mkdtemp, readFile, readlink, rm, symlink, writeFile } from 'fs/promises'
import { homedir, tmpdir } from 'os'
import { join } from 'path'
import { getDebugFilePath, updateLatestDebugLogSymlink } from './debug.js'

test('both debug-file forms expand only a leading home directory', () => {
  const argv = process.argv
  try {
    for (const [value, expected] of [
      ['~/my log', join(homedir().normalize('NFC'), 'my log')],
      ['~user/log', '~user/log'],
      ['./~/log', './~/log'],
    ] as const) {
      for (const args of [['--debug-file', value], ['--debug-file=' + value]]) {
        process.argv = [...argv.slice(0, 2), ...args]
        getDebugFilePath.cache.clear?.()
        assert.equal(getDebugFilePath(), expected)
      }
    }
  } finally {
    process.argv = argv
    getDebugFilePath.cache.clear?.()
  }
})

test('debug logging preserves a regular file named latest', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'moss-debug-'))
  try {
    const latest = join(dir, 'latest')
    await writeFile(latest, 'keep')
    await updateLatestDebugLogSymlink(join(dir, 'session.txt'))
    await updateLatestDebugLogSymlink(latest)
    assert.equal((await lstat(latest)).isFile(), true)
    assert.equal(await readFile(latest, 'utf8'), 'keep')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('debug logging refreshes latest when supported and preserves logs without symlink privileges', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'moss-debug-'))
  try {
    const latest = join(dir, 'latest')
    const first = join(dir, 'first.txt')
    const second = join(dir, 'second.txt')
    await writeFile(first, 'first')
    await writeFile(second, 'second')
    if (process.platform === 'win32') {
      try {
        await symlink(first, join(dir, 'probe'))
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EPERM') throw error
        await updateLatestDebugLogSymlink(first)
        assert.equal(await readFile(first, 'utf8'), 'first')
        await assert.rejects(lstat(latest), { code: 'ENOENT' })
        return
      }
    }
    await updateLatestDebugLogSymlink(first)
    assert.equal(await readlink(latest), first)
    await updateLatestDebugLogSymlink(second)
    assert.equal(await readlink(latest), second)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
