import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import type { AppState } from '../../state/AppState.js'
import { getCommandQueue, remove } from '../../utils/messageQueueManager.js'
import { enqueueAgentNotification } from './LocalAgentTask.js'

function failedNotice(error: string): string {
  const taskId = randomUUID()
  let state = {
    tasks: { [taskId]: { id: taskId, status: 'failed', notified: false, error } },
    speculation: { status: 'idle' },
  } as unknown as AppState
  const notify = () => enqueueAgentNotification({
    taskId,
    status: 'failed',
    error,
    description: 'worker',
    setAppState: update => { state = update(state) },
  })
  notify()
  notify()
  const notices = getCommandQueue().filter(c => c.backgroundTaskId === taskId)
  try {
    assert.equal(notices.length, 1)
    assert.equal((state.tasks[taskId] as { error?: string }).error, error)
    return String(notices[0]!.value)
  } finally {
    remove(notices)
  }
}

test('failed agent notifications bound large errors without changing the saved error', () => {
  const exact = 'x'.repeat(11024)
  assert.ok(failedNotice(exact).includes(exact))
  const message = failedNotice('A'.repeat(5000) + 'x'.repeat(1025) + 'B'.repeat(5000))
  assert.ok(message.includes('A'.repeat(5000) + '\n\n... [1025 characters truncated] ...\n\n' + 'B'.repeat(5000)))
})

test('error truncation does not split surrogate pairs at either end', () => {
  const pair = String.fromCodePoint(0x1f4c1)
  const message = failedNotice('a'.repeat(4999) + pair + 'x'.repeat(2000) + pair + 'b'.repeat(4999))
  assert.match(message, /2004 characters truncated/)
  assert.doesNotMatch(message, /[\uD800-\uDFFF]/)
})
