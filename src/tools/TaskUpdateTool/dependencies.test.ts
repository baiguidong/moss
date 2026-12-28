import { expect, spyOn, test } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { ToolUseContext } from '../../Tool.js'
import { asSessionId } from '../../types/ids.js'
import * as swarms from '../../utils/agentSwarmsEnabled.js'
import * as hooks from '../../utils/hooks.js'
import { readMailbox } from '../../utils/teammateMailbox.js'
import { runWithSessionIdContext } from '../../utils/sessionIdContext.js'
import { createTask, getTask, updateTask } from '../../utils/tasks.js'
import { TaskUpdateTool } from './TaskUpdateTool.js'

test('metadata patches merge with updates made while completion hooks run', async () => {
  const root = await mkdtemp(join(tmpdir(), 'moss-task-metadata-'))
  const id = asSessionId(randomUUID())
  const completed = spyOn(hooks, 'executeTaskCompletedHooks').mockImplementation(async function* (taskId: string) {
    await updateTask(id, taskId, { metadata: { other: 2, remove: true } })
  })
  try {
    await runWithSessionIdContext(id, root, async () => {
      const taskId = await createTask(id, {
        subject: 'task', description: '', status: 'pending', blocks: [], blockedBy: [],
        metadata: { previous: 1 },
      })
      const context = { setAppState() {}, getAppState: () => ({ tasks: {} }) } as unknown as ToolUseContext
      await TaskUpdateTool.call({
        taskId, status: 'completed', metadata: { remove: null, added: 42 },
      }, context)
      const saved = await getTask(id, taskId)
      expect(saved?.status).toBe('completed')
      expect(saved?.metadata).toEqual({ other: 2, added: 42 })
    }, { kind: 'session', sessionId: id }, { MOSS_CONFIG_DIR: root })
  } finally {
    completed.mockRestore()
    await rm(root, { recursive: true, force: true })
  }
})

test('completion hooks and the new owner receive the updated task details', async () => {
  const root = await mkdtemp(join(tmpdir(), 'moss-task-update-'))
  const id = asSessionId(randomUUID())
  const enabled = spyOn(swarms, 'isAgentSwarmsEnabled').mockReturnValue(true)
  const completed = spyOn(hooks, 'executeTaskCompletedHooks').mockImplementation(async function* () {})
  try {
    await runWithSessionIdContext(id, root, async () => {
      const taskId = await createTask(id, {
        subject: 'old', description: 'previous', status: 'pending', blocks: [], blockedBy: [],
      })
      const context = { setAppState() {}, getAppState: () => ({ tasks: {} }) } as unknown as ToolUseContext
      await TaskUpdateTool.call({
        taskId, subject: 'new', description: '', status: 'completed', owner: 'peer',
      }, context)
      expect(completed.mock.calls[0]?.slice(0, 3)).toEqual([taskId, 'new', ''])
      const messages = await readMailbox('peer', id)
      expect(messages).toHaveLength(1)
      expect(JSON.parse(messages[0]!.text)).toMatchObject({ taskId, subject: 'new', description: '' })
    }, { kind: 'session', sessionId: id }, { MOSS_CONFIG_DIR: root })
  } finally {
    enabled.mockRestore()
    completed.mockRestore()
    await rm(root, { recursive: true, force: true })
  }
})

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
