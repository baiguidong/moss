import { expect, test } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { ToolUseContext } from '../../Tool.js'
import { asSessionId } from '../../types/ids.js'
import { runWithSessionIdContext } from '../../utils/sessionIdContext.js'
import { createTask, getTask } from '../../utils/tasks.js'
import { TaskUpdateTool } from './TaskUpdateTool.js'

test('missing dependencies are reported once and never marked as added', async () => {
  const root = await mkdtemp(join(tmpdir(), 'moss-task-dependency-'))
  const id = asSessionId(randomUUID())
  try {
    await runWithSessionIdContext(id, root, async () => {
      const task = { subject: 'task', description: '', status: 'pending' as const, blocks: [], blockedBy: [] }
      const first = await createTask(id, task)
      const second = await createTask(id, task)
      const context = { setAppState() {}, getAppState: () => ({ tasks: {} }) } as unknown as ToolUseContext
      const { data } = await TaskUpdateTool.call({
        taskId: first, addBlocks: [second, '999', '999'], addBlockedBy: ['888'],
      }, context)
      expect(data.updatedFields).toEqual(['blocks'])
      expect(data.error).toContain('#999, #888')
      expect((await getTask(id, first))?.blocks).toEqual([second])
      expect((await getTask(id, second))?.blockedBy).toEqual([first])
    }, { kind: 'session', sessionId: id }, { MOSS_CONFIG_DIR: root })
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
