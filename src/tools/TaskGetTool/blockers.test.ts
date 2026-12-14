import { expect, test } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { asSessionId } from '../../types/ids.js'
import { runWithSessionIdContext } from '../../utils/sessionIdContext.js'
import { createTask, getTask, updateTask } from '../../utils/tasks.js'
import { TaskGetTool } from './TaskGetTool.js'

test('TaskGet shows open blockers in stored order, including reopened tasks', async () => {
  const root = await mkdtemp(join(tmpdir(), 'moss-task-get-'))
  const id = asSessionId(randomUUID())
  try {
    await runWithSessionIdContext(id, root, async () => {
      const task = { subject: 'task', description: '', status: 'pending' as const, blocks: [], blockedBy: [] }
      const first = await createTask(id, task)
      const second = await createTask(id, task)
      const target = await createTask(id, { ...task, blockedBy: [second, first] })
      await updateTask(id, second, { blocks: [target], status: 'completed' })
      await updateTask(id, target, { status: 'completed' })

      const read = async (taskId: string) => (await TaskGetTool.call({ taskId })).data.task
      expect((await read(target))?.blockedBy).toEqual([first])
      expect((await read(second))?.blocks).toEqual([target])
      expect((await getTask(id, target))?.blockedBy).toEqual([second, first])

      await updateTask(id, second, { status: 'in_progress' })
      expect((await read(target))?.blockedBy).toEqual([second, first])
      expect(await read('999')).toBeNull()
    }, { kind: 'session', sessionId: id }, { MOSS_CONFIG_DIR: root })
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
