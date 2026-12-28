import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { ToolUseContext } from '../../Tool.js'
import { TaskStopTool } from './TaskStopTool.js'

function validate(task_id: string) {
  const running = { type: 'local_agent', status: 'running', isBackgrounded: true }
  const state = {
    tasks: {
      a1: { ...running, id: 'a1', description: 'named work' },
      a2: { ...running, id: 'a2', description: 'anonymous work' },
      a3: { ...running, id: 'a3', status: 'completed' },
      a4: { ...running, id: 'a4', isBackgrounded: false },
      shell: { id: 'shell', type: 'local_bash', status: 'completed' },
    },
    agentNameRegistry: new Map([
      ['writer', 'a1'], ['finished', 'a3'], ['foreground', 'a4'], ['shell', 'a1'],
    ]),
  }
  const context = { getAppState: () => state } as unknown as ToolUseContext
  return TaskStopTool.validateInput!({ task_id }, context)
}

test('TaskStop accepts a background name and prefers an exact task ID', async () => {
  assert.equal((await validate('writer')).result, true)
  assert.equal((await validate('a2')).result, true)
  assert.equal((await validate('shell')).result, false)
  assert.equal((await validate('foreground')).result, false)
})

test('TaskStop hints include only active background agents', async () => {
  const result = await validate('unknown')
  assert.equal(result.result, false)
  if (result.result === false) {
    assert.match(result.message, /writer/)
    assert.match(result.message, /a2 \(anonymous work\)/)
    assert.doesNotMatch(result.message, /finished|foreground|shell/)
  }
})

test('TaskStop treats missing task tables and inherited keys as unknown IDs', async () => {
  for (const tasks of [undefined, {}]) {
    const context = { getAppState: () => ({ tasks }) } as unknown as ToolUseContext
    const result = await TaskStopTool.validateInput!({ task_id: 'constructor' }, context)
    assert.deepEqual(result, {
      result: false,
      message: 'No task found with ID: constructor',
      errorCode: 1,
    })
  }
})
