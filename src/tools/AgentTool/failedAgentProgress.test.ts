import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import type { AppState } from '../../state/AppState.js'
import type { ToolUseContext } from '../../Tool.js'
import { getCommandQueue, remove } from '../../utils/messageQueueManager.js'
import { createAssistantMessage, createUserMessage } from '../../utils/messages.js'
import { runAsyncAgentLifecycle } from './agentToolUtils.js'

async function failedAgent(progress: string[]) {
  const taskId = randomUUID()
  let state = {
    tasks: { [taskId]: { id: taskId, type: 'local_agent', status: 'running', notified: false } },
    speculation: { status: 'idle' },
  } as unknown as AppState
  await runAsyncAgentLifecycle({
    taskId,
    abortController: new AbortController(),
    async *makeStream() {
      for (const content of progress) yield createAssistantMessage({ content })
      yield createUserMessage({ content: 'tool result' })
      yield { ...createAssistantMessage({ content: 'API error' }), isApiErrorMessage: true }
      throw new Error('request failed')
    },
    metadata: { startTime: Date.now() } as Parameters<typeof runAsyncAgentLifecycle>[0]['metadata'],
    description: 'test worker',
    toolUseContext: { getAppState: () => state, options: { tools: [] } } as unknown as ToolUseContext,
    rootSetAppState: update => { state = update(state) },
    agentIdForCleanup: taskId,
    enableSummarization: false,
    getWorktreeResult: async () => ({}),
  })
  const notices = getCommandQueue().filter(c => c.backgroundTaskId === taskId)
  try {
    assert.equal(notices.length, 1)
    assert.equal(state.tasks[taskId]?.status, 'failed')
    const message = String(notices[0]!.value)
    assert.match(message, /failed: request failed/)
    return message
  } finally {
    remove(notices)
  }
}

test('failed background agents report the latest useful progress', async () => {
  const message = await failedAgent(['first answer', 'latest answer'])
  assert.match(message, /<result>latest answer<\/result>/)
  assert.doesNotMatch(message, /first answer|tool result|API error/)
})

test('failed background agents with no progress do not repeat the API error', async () => {
  assert.doesNotMatch(await failedAgent([]), /<result>/)
})
