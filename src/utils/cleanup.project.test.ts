import { expect, test } from 'bun:test'
import { mkdtemp, mkdir, writeFile, readdir, rm, utimes, symlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { cleanupProjectSessions, isProjectStorageEntry } from './cleanup'

test('session expiry only prunes old child transcripts after their parent has gone', async () => {
  const root = await mkdtemp(join(tmpdir(), 'expiry-'))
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
    await rm(root, { recursive: true, force: true })
  }
})

test.skipIf(process.platform === 'win32')('expiry does not traverse a linked results directory', async () => {
  const root = await mkdtemp(join(tmpdir(), 'expiry-link-'))
  try {
    const session = join(root, 'projects', 'project', 'session')
    await mkdir(session, { recursive: true })
    await mkdir(join(root, 'outside'))
    const file = join(root, 'outside', 'old.txt')
    await writeFile(file, 'keep')
    await utimes(file, 1, 1)
    await symlink(join(root, 'outside'), join(session, 'tool-results'))
    expect(await cleanupProjectSessions(join(root, 'projects'))).toEqual({ messages: 0, errors: 0 })
    expect(await readdir(join(root, 'outside'))).toEqual(['old.txt'])
    expect((await cleanupProjectSessions(file)).errors).toBe(1)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('session cleanup excludes project memory and reserved storage', () => {
  for (const name of ['memory', 'Memory', 'TINY_MEMORY', 'connector-downloads', '.session-aliases']) {
    expect(isProjectStorageEntry(name)).toBe(true)
  }
  expect(isProjectStorageEntry('0b096c00-35c9-4176-aebf-afcdeef73285')).toBe(false)
})
