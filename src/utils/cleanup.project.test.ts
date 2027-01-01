import { expect, test, spyOn } from 'bun:test'
import * as settings from './settings/settings.js'
import { SettingsSchema } from './settings/types.js'
import { mkdtemp, mkdir, writeFile, readdir, rm, utimes, symlink, lstat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { cleanupOldFileHistoryBackups, cleanupOldSessionEnvDirs, cleanupProjectSessions, isProjectStorageEntry } from './cleanup'
import { getMossConfigHomeDir } from './envUtils.js'
import { cleanupOldImageCaches } from './imageStore.js'

test('cleanup expires old entries without unlinking relocated storage roots', async () => {
  const root = await mkdtemp(join(tmpdir(), 'moss-relocated-expiry-'))
  const config = join(root, 'config')
  const previous = process.env.MOSS_CONFIG_DIR
  const read = spyOn(settings, 'getSettings_DEPRECATED').mockReturnValue({ cleanupPeriodDays: 1 })
  try {
    await mkdir(config)
    process.env.MOSS_CONFIG_DIR = config
    expect(getMossConfigHomeDir()).toBe(config)
    const names = ['image-cache', 'session-env', 'file-history']
    for (const name of names) {
      const target = join(root, name)
      const old = join(target, 'old')
      await mkdir(old, { recursive: true })
      await utimes(old, 1, 1)
      if (name === 'file-history') await writeFile(join(target, 'fresh.txt'), 'keep')
      const junction = process.platform === 'win32' && name !== 'image-cache'
      await symlink(target, join(config, name), junction ? 'junction' : 'dir')
    }
    await cleanupOldImageCaches()
    await cleanupOldSessionEnvDirs()
    await cleanupOldFileHistoryBackups()
    for (const name of names) {
      expect(await readdir(join(root, name))).toEqual(name === 'file-history' ? ['fresh.txt'] : [])
      expect((await lstat(join(config, name))).isSymbolicLink()).toBe(true)
    }
  } finally {
    read.mockRestore()
    if (previous === undefined) delete process.env.MOSS_CONFIG_DIR
    else process.env.MOSS_CONFIG_DIR = previous
    await rm(root, { recursive: true, force: true })
  }
})

test('cleanup leaves empty PDF render directories in place until they expire', async () => {
  const root = await mkdtemp(join(tmpdir(), 'pdf-render-cleanup-'))
  const read = spyOn(settings, 'getSettings_DEPRECATED').mockReturnValue({ cleanupPeriodDays: 1 })
  try {
    const results = join(root, 'project', 'session', 'tool-results')
    const active = join(results, 'pdf-active')
    const expired = join(results, 'pdf-expired')
    await mkdir(active, { recursive: true })
    await mkdir(expired)
    await utimes(expired, 1, 1)
    await cleanupProjectSessions(root)
    await writeFile(join(active, 'page-1.jpg'), 'rendered')
    expect(await readdir(results)).toEqual(['pdf-active'])
  } finally {
    read.mockRestore()
    await rm(root, { recursive: true, force: true })
  }
})

test('history retention can be omitted or configured in whole positive days', () => {
  const schema = SettingsSchema().shape.cleanupPeriodDays
  expect(schema.parse(undefined)).toBeUndefined()
  expect(schema.parse(17)).toBe(17)
  for (const value of [0, -1, 1.5, '3', null]) {
    expect(schema.safeParse(value).success).toBe(false)
  }
})

test('no expiry without a period, then expire only files older than configured', async () => {
  const root = await mkdtemp(join(tmpdir(), 'expiry-days-'))
  const read = spyOn(settings, 'getSettings_DEPRECATED').mockReturnValue({})
  try {
    const project = join(root, 'project')
    await mkdir(project)
    for (const days of [1, 5, 365]) {
      const file = join(project, days + '.jsonl')
      const date = new Date(Date.now() - days * 86400000)
      await writeFile(file, '{}')
      await utimes(file, date, date)
    }
    expect((await cleanupProjectSessions(root)).messages).toBe(0)
    read.mockReturnValue({ cleanupPeriodDays: 0 })
    expect((await cleanupProjectSessions(root)).messages).toBe(0)
    read.mockReturnValue({ cleanupPeriodDays: 17 })
    expect((await cleanupProjectSessions(root)).messages).toBe(1)
    expect((await readdir(project)).sort()).toEqual(['1.jsonl', '5.jsonl'])
    read.mockReturnValue({ cleanupPeriodDays: 3 })
    expect((await cleanupProjectSessions(root)).messages).toBe(1)
    expect(await readdir(project)).toEqual(['1.jsonl'])
  } finally {
    read.mockRestore()
    await rm(root, { recursive: true, force: true })
  }
})

test('session expiry only prunes old child transcripts after their parent has gone', async () => {
  const root = await mkdtemp(join(tmpdir(), 'expiry-'))
  const read = spyOn(settings, 'getSettings_DEPRECATED').mockReturnValue({ cleanupPeriodDays: 30 })
  try {
    const id = '0b096c00-35c9-4176-aebf-afcdeef73285'
    const project = join(root, 'project')
    const children = join(project, id, 'subagents')
    await mkdir(children, { recursive: true })
    for (const file of [join(project, id + '.jsonl'), join(children, 'agent-old.jsonl'), join(children, 'keep.txt')]) {
      await writeFile(file, '{}')
      await utimes(file, 1, 1)
    }
    await writeFile(join(children, 'agent-new.jsonl'), '{}')
    expect(await cleanupProjectSessions(root)).toEqual({ messages: 1, errors: 0 })
    expect(await readdir(children)).toContain('agent-old.jsonl')
    expect(await cleanupProjectSessions(root)).toEqual({ messages: 1, errors: 0 })
    expect((await readdir(children)).sort()).toEqual(['agent-new.jsonl', 'keep.txt'])
  } finally {
    read.mockRestore()
    await rm(root, { recursive: true, force: true })
  }
})

test('expiry does not traverse a linked results directory', async () => {
  const root = await mkdtemp(join(tmpdir(), 'expiry-link-'))
  const read = spyOn(settings, 'getSettings_DEPRECATED').mockReturnValue({ cleanupPeriodDays: 30 })
  try {
    const session = join(root, 'projects', 'project', 'session')
    await mkdir(session, { recursive: true })
    await mkdir(join(root, 'outside'))
    const file = join(root, 'outside', 'old.txt')
    await writeFile(file, 'keep')
    await utimes(file, 1, 1)
    await symlink(join(root, 'outside'), join(session, 'tool-results'), process.platform === 'win32' ? 'junction' : 'dir')
    expect(await cleanupProjectSessions(join(root, 'projects'))).toEqual({ messages: 0, errors: 0 })
    expect(await readdir(join(root, 'outside'))).toEqual(['old.txt'])
    expect((await cleanupProjectSessions(file)).errors).toBe(1)
  } finally {
    read.mockRestore()
    await rm(root, { recursive: true, force: true })
  }
})

test('session cleanup excludes project memory and reserved storage', () => {
  for (const name of ['memory', 'Memory', 'TINY_MEMORY', 'connector-downloads', '.session-aliases']) {
    expect(isProjectStorageEntry(name)).toBe(true)
  }
  expect(isProjectStorageEntry('0b096c00-35c9-4176-aebf-afcdeef73285')).toBe(false)
})
