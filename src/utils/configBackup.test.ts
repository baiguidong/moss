import { afterEach, beforeEach, expect, test } from 'bun:test'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs'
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

test('MCP edits never bypass a held config lock and retry on release', async () => {
  const child = Bun.spawn([process.execPath, '-e', `
    import { mock } from 'bun:test'
    import assert from 'node:assert/strict'
    import { mkdirSync, readFileSync, rmdirSync, writeFileSync } from 'node:fs'
    mock.module('color-diff-napi', () => ({ ColorDiff: {}, ColorFile: {}, getSyntaxTheme: () => ({}) }))
    const { enableConfigs } = await import('./src/utils/config.ts')
    const { addMcpConfig, removeMcpConfig } = await import('./src/services/mcp/config.ts')
    enableConfigs()
    const path = process.env.MOSS_CONFIG_DIR + '/moss.json'
    const read = () => JSON.parse(readFileSync(path, 'utf8'))
    const server = { command: 'fixture', args: [] }
    await addMcpConfig('fixture', server, 'user')
    mkdirSync(path + '.lock')
    process.env.CLAUDE_CODE_CONFIG_LOCK_WAIT_MS = '0'
    await assert.rejects(removeMcpConfig('fixture', 'user'), /locked/)
    await assert.rejects(addMcpConfig('blocked', server, 'local'), /locked/)
    assert.equal(read().mcpServers.fixture.command, 'fixture')
    assert.ok(!JSON.stringify(read()).includes('blocked'))
    process.env.CLAUDE_CODE_CONFIG_LOCK_WAIT_MS = '2000'
    setTimeout(() => {
      writeFileSync(path, JSON.stringify({ ...read(), numStartups: 47 }))
      rmdirSync(path + '.lock')
    }, 50)
    await removeMcpConfig('fixture', 'user')
    assert.equal(read().numStartups, 47)
    assert.ok(!read().mcpServers?.fixture)
  `], { env: { ...process.env, NODE_ENV: 'production', MOSS_CONFIG_DIR: root, HOME: root }, stderr: 'pipe', stdout: 'ignore' })
  const output = await new Response(child.stderr).text()
  expect(await child.exited, output).toBe(0)
})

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

test('startup accepts a blank global config only when there is no backup to recover', async () => {
  const start = async () => {
    const child = Bun.spawn([process.execPath, '-e', `
      import { mock } from 'bun:test'
      mock.module('color-diff-napi', () => ({ ColorDiff: {}, ColorFile: {}, getSyntaxTheme: () => ({}) }))
      const { enableConfigs } = await import('./src/utils/config.ts')
      enableConfigs()
    `], { env: { ...process.env, MOSS_CONFIG_DIR: root }, stderr: 'pipe', stdout: 'ignore' })
    const stderr = await new Response(child.stderr).text()
    return { exit: await child.exited, stderr }
  }
  writeFileSync(file, ' \0\r\n')
  backup('100', '{}')
  const empty = await start()
  expect(empty.exit).toBe(0)
  expect(empty.stderr).toContain('starting with defaults')
  backup('200', '{"numStartups":2}')
  const recoverable = await start()
  expect(recoverable.exit).not.toBe(0)
  expect(recoverable.stderr).toContain('moss.json.backup.200')
})

test('background config writes respect another process holding the lock, including first creation', () => {
  const child = spawnSync(process.execPath, ['-e', `
    import { mock } from 'bun:test'
    import assert from 'node:assert/strict'
    import { existsSync, readFileSync, writeFileSync, mkdirSync, rmdirSync } from 'node:fs'
    mock.module('color-diff-napi', () => ({ ColorDiff: {}, ColorFile: {}, getSyntaxTheme: () => ({}) }))
    const { enableConfigs, saveGlobalConfig, saveCurrentProjectConfig } = await import('./src/utils/config.ts')
    enableConfigs()
    const file = require('node:path').join(process.env.MOSS_CONFIG_DIR, 'moss.json')
    const update = config => ({ ...config, numStartups: 77 })
    mkdirSync(file + '.lock')
    saveGlobalConfig(update)
    assert.equal(existsSync(file), false)
    const source = '{"projects":{"keep":{}}}'
    writeFileSync(file, source)
    saveCurrentProjectConfig(update)
    saveGlobalConfig(update)
    assert.equal(readFileSync(file, 'utf8'), source)
    rmdirSync(file + '.lock')
    saveGlobalConfig(update)
  `], { env: { ...process.env, NODE_ENV: 'production', MOSS_CONFIG_DIR: root }, encoding: 'utf8' })
  expect(child.stderr).toBe('')
  expect(child.status).toBe(0)
  expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({ numStartups: 77, projects: { keep: {} } })
})

test('read-only config keeps optional changes in memory and rejects required writes', () => {
  const source = '{"numStartups":17,"projects":{"keep":{}}}'
  writeFileSync(file, source)
  const child = spawnSync(process.execPath, ['-e', `
    import { mock } from 'bun:test'
    import assert from 'node:assert/strict'
    mock.module('color-diff-napi', () => ({ ColorDiff: {}, ColorFile: {}, getSyntaxTheme: () => ({}) }))
    const { getFsImplementation } = await import('./src/utils/fsOperations.ts')
    const { enableConfigs, getGlobalConfig, saveGlobalConfig, saveCurrentProjectConfig } = await import('./src/utils/config.ts')
    enableConfigs()
    const fs = getFsImplementation()
    const mkdir = fs.mkdirSync
    fs.mkdirSync = (dir, ...args) => {
      if (dir === process.env.MOSS_CONFIG_DIR) {
        throw Object.assign(new Error('read only'), { code: 'EROFS' })
      }
      return mkdir.call(fs, dir, ...args)
    }
    const update = current => ({ ...current, numStartups: current.numStartups + 1 })
    saveGlobalConfig(update)
    saveCurrentProjectConfig(current => ({ ...current, lastCost: 1 }))
    saveGlobalConfig(update)
    assert.equal(getGlobalConfig().numStartups, 19)
    assert(getGlobalConfig().projects.keep)
    assert(Object.values(getGlobalConfig().projects).some(p => p.lastCost === 1))
    assert.throws(() => saveGlobalConfig(update, { requireLock: true }))
  `], { env: { ...process.env, NODE_ENV: 'production', MOSS_CONFIG_DIR: root }, encoding: 'utf8' })
  expect(child.status).toBe(0)
  expect(child.stderr.match(/Moss cannot write/g)).toHaveLength(1)
  expect(readFileSync(file, 'utf8')).toBe(source)
})

test('a failed config re-read skips the save and allows a later retry', () => {
  const source = '{"numStartups":17,"projects":{"keep":{}}}'
  writeFileSync(file, source)
  const child = spawnSync(process.execPath, ['-e', `
    import { mock } from 'bun:test'
    import assert from 'node:assert/strict'
    import { readFileSync, writeFileSync, mkdirSync, rmdirSync } from 'node:fs'
    mock.module('color-diff-napi', () => ({ ColorDiff: {}, ColorFile: {}, getSyntaxTheme: () => ({}) }))
    const { getFsImplementation } = await import('./src/utils/fsOperations.ts')
    const { enableConfigs, saveGlobalConfig, saveCurrentProjectConfig } = await import('./src/utils/config.ts')
    enableConfigs()
    const file = require('node:path').join(process.env.MOSS_CONFIG_DIR, 'moss.json')
    const source = readFileSync(file, 'utf8')
    const fs = getFsImplementation()
    const read = fs.readFileSync
    const update = config => ({ ...config, numStartups: 77 })
    fs.readFileSync = (path, options) => {
      if (path === file) throw Object.assign(new Error('read timed out'), { code: 'ETIMEDOUT' })
      return read(path, options)
    }
    for (const save of [saveGlobalConfig, saveCurrentProjectConfig]) {
      save(update)
      assert.equal(readFileSync(file, 'utf8'), source)
      assert.throws(() => save(update, { requireLock: true }), /read timed out/)
      mkdirSync(file + '.lock')
      save(update)
      rmdirSync(file + '.lock')
      assert.equal(readFileSync(file, 'utf8'), source)
    }
    fs.readFileSync = read
    writeFileSync(file, '{"partial":')
    saveGlobalConfig(update)
    assert.equal(readFileSync(file, 'utf8'), '{"partial":')
    writeFileSync(file, source)
    saveGlobalConfig(update, { requireLock: true })
  `], { env: { ...process.env, NODE_ENV: 'production', MOSS_CONFIG_DIR: root }, encoding: 'utf8' })
  expect(child.stderr).toBe('')
  expect(child.status).toBe(0)
  expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({ numStartups: 77, projects: { keep: {} } })
})

test('a startup I/O error protects the config even after the disk recovers', () => {
  const source = '{"numStartups":17,"projects":{"keep":{}}}'
  writeFileSync(file, source)
  const child = spawnSync(process.execPath, ['-e', `
    import { mock } from 'bun:test'
    import assert from 'node:assert/strict'
    mock.module('color-diff-napi', () => ({ ColorDiff: {}, ColorFile: {}, getSyntaxTheme: () => ({}) }))
    const { getFsImplementation } = await import('./src/utils/fsOperations.ts')
    const { enableConfigs, saveGlobalConfig, saveCurrentProjectConfig } = await import('./src/utils/config.ts')
    const fs = getFsImplementation()
    const read = fs.readFileSync
    fs.readFileSync = (path, options) => {
      if (path === require('node:path').join(process.env.MOSS_CONFIG_DIR, 'moss.json')) {
        throw Object.assign(new Error('disk unavailable'), { code: 'EIO' })
      }
      return read(path, options)
    }
    enableConfigs()
    fs.readFileSync = read
    for (const save of [saveGlobalConfig, saveCurrentProjectConfig]) {
      const update = config => ({ ...config, numStartups: 77 })
      save(update)
      assert.throws(() => save(update, { requireLock: true }), /Cannot update/)
    }
  `], { env: { ...process.env, NODE_ENV: 'production', MOSS_CONFIG_DIR: root }, encoding: 'utf8' })
  expect(readFileSync(file, 'utf8')).toBe(source)
  expect(child.stderr).toContain('EIO')
  expect(child.status).toBe(0)
})

test('shutdown after invalid startup configuration preserves the file through both kinds of config save', async () => {
  const source = '{"projects":{"unfinished"'
  writeFileSync(file, source)
  const child = Bun.spawn([process.execPath, '-e', `
    import { mock } from 'bun:test'
    mock.module('color-diff-napi', () => ({ ColorDiff: {}, ColorFile: {}, getSyntaxTheme: () => ({}) }))
    const { enableConfigs, preserveInvalidConfigOnExit, saveGlobalConfig, saveCurrentProjectConfig } = await import('./src/utils/config.ts')
    try { enableConfigs() } catch (error) {
      process.stderr.write(preserveInvalidConfigOnExit(error))
      saveGlobalConfig(config => ({ ...config, numStartups: 77 }))
      saveCurrentProjectConfig(config => ({ ...config, hasTrustDialogAccepted: true }))
      process.exitCode = 1
    }
  `], { env: { ...process.env, NODE_ENV: 'production', MOSS_CONFIG_DIR: root }, stderr: 'pipe', stdout: 'ignore' })
  expect(await child.exited).toBe(1)
  expect(await new Response(child.stderr).text()).toContain('move the file aside')
  expect(await Bun.file(file).text()).toBe(source)
})

test('interactive reset requires a backup, an unchanged source and the config lock', () => {
  const child = spawnSync(process.execPath, ['-e', `
    import { mock } from 'bun:test'
    import assert from 'node:assert/strict'
    import { mkdirSync, readFileSync, readdirSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs'
    mock.module('color-diff-napi', () => ({ ColorDiff: {}, ColorFile: {}, getSyntaxTheme: () => ({}) }))
    const { enableConfigs, resetInvalidConfig } = await import('./src/utils/config.ts')
    const path = process.env.MOSS_CONFIG_DIR + '/moss.json'
    const backups = process.env.MOSS_CONFIG_DIR + '/backups'
    const original = '{"probe":'
    writeFileSync(path, original)
    let failure
    try { enableConfigs() } catch (error) { failure = error }
    assert.ok(failure)
    const read = () => readFileSync(path, 'utf8')
    mkdirSync(path + '.lock')
    assert.equal(resetInvalidConfig(failure), false)
    assert.equal(read(), original)
    rmdirSync(path + '.lock')
    rmdirSync(backups)
    writeFileSync(backups, 'blocked')
    assert.equal(resetInvalidConfig(failure), false)
    assert.equal(read(), original)
    unlinkSync(backups)
    writeFileSync(path, '{"fixed":true}')
    assert.equal(resetInvalidConfig(failure), false)
    assert.equal(read(), '{"fixed":true}')
    writeFileSync(path, original)
    assert.equal(resetInvalidConfig(failure), true)
    assert.deepEqual(JSON.parse(read()), JSON.parse(JSON.stringify(failure.defaultConfig)))
    assert.ok(readdirSync(backups).some(name => readFileSync(backups + '/' + name, 'utf8') === original))
  `], { env: { ...process.env, NODE_ENV: 'production', MOSS_CONFIG_DIR: root }, encoding: 'utf8' })
  expect(child.status, child.stderr).toBe(0)
})

test('a global config save preserves malformed project entries while removing legacy history', async () => {
  const projects = { missing: null, invalid: 'legacy', valid: { allowedTools: [], history: ['old'] } }
  writeFileSync(file, JSON.stringify({ projects }))
  const child = Bun.spawn([process.execPath, '-e', `
    import { mock } from 'bun:test'
    mock.module('color-diff-napi', () => ({ ColorDiff: {}, ColorFile: {}, getSyntaxTheme: () => ({}) }))
    const { enableConfigs, saveGlobalConfig } = await import('./src/utils/config.ts')
    enableConfigs()
    saveGlobalConfig(config => ({ ...config, numStartups: 77 }))
  `], { env: { ...process.env, NODE_ENV: 'production', MOSS_CONFIG_DIR: root }, stderr: 'pipe', stdout: 'ignore' })
  expect(await child.exited).toBe(0)
  const saved = await Bun.file(file).json()
  expect(saved.numStartups).toBe(77)
  expect(saved.projects).toEqual({ ...projects, valid: { allowedTools: [] } })
})
