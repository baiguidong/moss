import { expect, test } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { asSessionId } from '../types/ids.js'
import * as lockfile from './lockfile.js'
import { runWithSessionIdContext } from './sessionIdContext.js'
import { createTask, deleteTask, getTask, getTaskPath, updateTask } from './tasks.js'

const pending = { subject: 'task', description: '', status: 'pending' as const, blocks: [], blockedBy: [] }

async function withTaskList(run: (id: string) => Promise<void>) {
  const root = await mkdtemp(join(tmpdir(), 'moss-task-deletion-'))
  const id = asSessionId(randomUUID())
  try {
    await runWithSessionIdContext(id, root, () => run(id), { kind: 'session', sessionId: id }, { MOSS_CONFIG_DIR: root })
  } finally {
    await rm(root, { recursive: true, force: true })
  }
}

test('dependency cleanup preserves a concurrent edit to the surviving task', () => withTaskList(async id => {
  const removed = await createTask(id, pending)
  const other = await createTask(id, pending)
  const survivor = await createTask(id, { ...pending, blockedBy: [removed] })
  const relatedPath = getTaskPath(id, survivor)
  const relatedRelease = await lockfile.lock(relatedPath)
  const deletion = deleteTask(id, removed)
  try {
    // A second writer changes the survivor while dependency cleanup waits.
    for (let i = 0; i < 100 && await getTask(id, removed); i++) await delay(10)
    expect(await getTask(id, removed)).toBeNull()
    await delay(100)
    const current = JSON.parse(await readFile(relatedPath, 'utf8'))
    await writeFile(relatedPath, JSON.stringify({ ...current, blockedBy: [removed, other], subject: 'revised' }))
  } finally {
    await relatedRelease()
    await deletion
  }
  expect(await deletion).toBe(true)
  expect(await getTask(id, survivor)).toMatchObject({ blockedBy: [other], subject: 'revised' })
  expect(await updateTask(id, removed, { subject: 'too late' })).toBeNull()
}))
