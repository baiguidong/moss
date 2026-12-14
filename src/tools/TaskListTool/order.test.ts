import { expect, test } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { asSessionId } from '../../types/ids.js'
import { runWithSessionIdContext } from '../../utils/sessionIdContext.js'
import { createTask, deleteTask, updateTask } from '../../utils/tasks.js'
import { TaskListTool } from './TaskListTool.js'

test('TaskList returns numeric ID order after a deletion and a status change', async () => {
  const root = await mkdtemp(join(tmpdir(), 'moss-task-order-'))
  const id = asSessionId(randomUUID())
  try {
    await runWithSessionIdContext(id, root, async () => {
      for (let i = 1; i <= 12; i++) {
        await createTask(id, {
          subject: String(i), description: '', status: 'pending', blocks: [], blockedBy: [],
        })
      }
      await updateTask(id, '3', { status: 'completed' })
      await deleteTask(id, '8')
      const { data } = await TaskListTool.call()
      expect(data.tasks.map(t => t.id)).toEqual(['1', '2', '3', '4', '5', '6', '7', '9', '10', '11', '12'])
      expect(data.tasks[2]?.status).toBe('completed')
    }, { kind: 'session', sessionId: id }, { MOSS_CONFIG_DIR: root })
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
