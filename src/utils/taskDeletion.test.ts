import { expect, test } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { asSessionId } from '../types/ids.js'
import * as lockfile from './lockfile.js'
import { runWithSessionIdContext } from './sessionIdContext.js'
import { createTask, deleteTask, getTask, getTaskPath, getTasksDir, listTasks, updateTask } from './tasks.js'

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

test('deletion rechecks the high water mark under the allocator lock', () => withTaskList(async id => {
  const task = await createTask(id, pending)
  const dir = getTasksDir(id)
  const release = await lockfile.lock(join(dir, '.lock'))
  const deletion = deleteTask(id, task)
  try {
    await delay(100)
    expect(await getTask(id, task)).not.toBeNull()
    await writeFile(join(dir, '.highwatermark'), '19')
  } finally {
    await release()
    await deletion
  }
  expect(await deletion).toBe(true)
  expect(await createTask(id, pending)).toBe('20')
}))

test('overlapping deletions retain the largest ID and remove dependencies from a shared survivor', () => withTaskList(async id => {
  const survivor = await createTask(id, pending)
  const removed = await Promise.all(Array.from({ length: 12 }, () => createTask(id, pending)))
  await updateTask(id, survivor, { blockedBy: removed })
  expect(await Promise.all(removed.map(task => deleteTask(id, task)))).toEqual(removed.map(() => true))
  expect((await listTasks(id)).map(task => task.id)).toEqual([survivor])
  expect((await getTask(id, survivor))?.blockedBy).toEqual([])
  expect(await createTask(id, pending)).toBe('14')
}))

test('deletion waits for the target writer even if the high water mark is already sufficient', () => withTaskList(async id => {
  const task = await createTask(id, pending)
  await writeFile(join(getTasksDir(id), '.highwatermark'), '10')
  const release = await lockfile.lock(getTaskPath(id, task))
  const deletion = deleteTask(id, task)
  try {
    await delay(100)
    expect(await getTask(id, task)).not.toBeNull()
  } finally {
    await release()
    await deletion
  }
  expect(await deletion).toBe(true)
  expect(await getTask(id, task)).toBeNull()
}))

test('a target lock that outlasts retries allows deletion, but a locked dependent reports failure', async () => {
  await withTaskList(async id => {
    const target = await createTask(id, pending)
    const survivor = await createTask(id, { ...pending, blocks: [target] })
    const releaseTarget = await lockfile.lock(getTaskPath(id, target))
    const releaseSurvivor = await lockfile.lock(getTaskPath(id, survivor))
    try {
      expect(await deleteTask(id, target)).toBe(false)
      expect(await getTask(id, target)).toBeNull()
      expect((await getTask(id, survivor))?.blocks).toEqual([target])
    } finally {
      await releaseSurvivor()
      await releaseTarget()
    }
  })
}, 15_000)
