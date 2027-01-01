import { expect, test } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { asSessionId } from '../types/ids.js'
import { runWithSessionIdContext } from './sessionIdContext.js'
import {
  clearSessionTaskScope,
  getTaskListId,
  getTaskListIdForSession,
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
