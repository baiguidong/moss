import { expect, test } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { asSessionId } from '../types/ids.js'
import { runWithSessionIdContext } from './sessionIdContext.js'
import { hasOtherTeamMembers } from './teammate.js'
import {
  carryTeamListAfterClear,
  clearSessionTaskScope,
  createTask,
  getTaskListId,
  getTaskListIdForSession,
  listTasks,
  preserveInterruptedTeamList,
  rememberTeamTaskList,
  setSessionTaskScope,
} from './tasks.js'

function withListId(value: string, run: () => void) {
  const original = process.env.CLAUDE_CODE_TASK_LIST_ID
  try {
    process.env.CLAUDE_CODE_TASK_LIST_ID = value
    run()
  } finally {
    if (original === undefined) delete process.env.CLAUDE_CODE_TASK_LIST_ID
    else process.env.CLAUDE_CODE_TASK_LIST_ID = original
  }
}

test('standalone sessions can explicitly share tasks across a fork', () => {
  withListId('shared_1-a', () => {
    for (const id of [asSessionId(randomUUID()), asSessionId(randomUUID())]) {
      expect(runWithSessionIdContext(id, null, getTaskListId)).toBe('shared_1-a')
    }
  })
})

test('an explicit CLI list cannot override embedded, project or team ownership', () => {
  const id = asSessionId(randomUUID())
  withListId('shared_1-a', () => {
    for (const executionEnvironment of ['server', 'desktop'] as const) {
      expect(runWithSessionIdContext(id, null, getTaskListId, undefined, undefined, {
        executionEnvironment,
      })).toBe(id)
    }
    expect(getTaskListIdForSession(id)).toBe(id)
    runWithSessionIdContext(id, null, () => {
      expect(getTaskListId()).toBe(`project-p__session-${id}`)
      try {
        setSessionTaskScope({ kind: 'team', teamId: 'local' })
        expect(getTaskListId()).toBe('local')
      } finally {
        clearSessionTaskScope()
      }
    }, { kind: 'project', projectId: 'p', sessionId: id })
  })
})

test('invalid list IDs do not alias another task directory', () => {
  const id = asSessionId(randomUUID())
  for (const value of ['', '   ', '../outside', 'a/b', 'a\\b', 'x'.repeat(256)]) {
    withListId(value, () => {
      expect(runWithSessionIdContext(id, null, getTaskListId)).toBe(id)
    })
  }
})

test('the leader should not wait for itself when closing a headless team', () => {
  const team = {
    leadAgentId: 'lead',
    teammates: { lead: {} },
  } as NonNullable<Parameters<typeof hasOtherTeamMembers>[0]>
  expect(hasOtherTeamMembers(undefined)).toBe(false)
  expect(hasOtherTeamMembers(team)).toBe(false)
  expect(hasOtherTeamMembers({ ...team, leadAgentId: 'another' })).toBe(true)
})

test('leader tasks survive a restart, clear and interruption but do not follow a fork', async () => {
  const root = await mkdtemp(join(tmpdir(), 'moss-team-lists-'))
  const id = asSessionId(randomUUID())
  const cleared = asSessionId(randomUUID())
  const fork = asSessionId(randomUUID())
  const incarnation = randomUUID()
  const run = <T>(current: typeof id, fn: () => T) =>
    runWithSessionIdContext(current, root, fn, undefined, { MOSS_CONFIG_DIR: root })
  const config = join(root, 'teams', 'demo', 'config.json')
  try {
    await mkdir(join(root, 'teams', 'demo'), { recursive: true })
    await writeFile(config, JSON.stringify({ incarnationId: incarnation }))
    await run(id, () => rememberTeamTaskList('Demo', incarnation))
    run(id, () => setSessionTaskScope({ kind: 'team', teamId: 'demo' }))
    await run(id, () => createTask(getTaskListId(), {
      subject: 'saved', description: '', status: 'pending', blocks: [], blockedBy: [],
    }))
    expect(run(id, getTaskListId)).toBe('demo')
    expect(run(fork, getTaskListId)).toBe(fork)
    await run(cleared, () => carryTeamListAfterClear(id))
    expect(run(cleared, getTaskListId)).toBe('demo')
    await run(cleared, () => preserveInterruptedTeamList(id, 'demo', incarnation))
    await writeFile(config, JSON.stringify({ incarnationId: randomUUID() }))
    for (const session of [id, cleared]) {
      const tasks = await run(session, () => listTasks(getTaskListId()))
      expect(tasks.map(t => t.subject)).toEqual(['saved'])
      expect(run(session, getTaskListId)).not.toBe('demo')
    }
    // A deleted team without an interruption snapshot cannot be revived by name.
    await run(fork, () => rememberTeamTaskList('demo', randomUUID()))
    expect(run(fork, getTaskListId)).toBe(fork)
    await rm(config)
    expect(run(fork, getTaskListId)).toBe(fork)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
