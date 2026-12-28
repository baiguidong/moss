import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { ToolUseContext } from './Tool.js'
import { query } from './query.js'
import type { QueryDeps } from './query/deps.js'
import { createAssistantMessage, createUserMessage } from './utils/messages.js'
import { asSystemPrompt } from './utils/systemPromptType.js'

async function run(failures: number, maxTurns?: number) {
  const messages = [createUserMessage({ content: 'inspect a file' })]
  const state = { toolPermissionContext: { mode: 'default' }, mcp: { clients: [], tools: [] }, sessionHooks: new Map() }
  const context = {
    options: {
      tools: [], commands: [], mainLoopModel: 'gpt-5.5', thinkingConfig: { type: 'disabled' },
      mcpClients: [], mcpResources: {}, isNonInteractiveSession: true,
      agentDefinitions: { activeAgents: [], allAgents: [] },
    },
    abortController: new AbortController(),
    getAppState: () => state,
    setAppState: () => {},
    setInProgressToolUseIDs: () => {},
    setResponseLength: () => {},
    readFileState: new Map(),
    messages,
  } as unknown as ToolUseContext
  let calls = 0
  let retries = 0
  const deps = {
    async *callModel({ messages }: { messages: unknown[] }) {
      if (calls++) assert.match(JSON.stringify(messages), /retry the tool call/)
      if (calls > failures) yield createAssistantMessage({ content: 'recovered' })
      else yield { type: 'stream_event', event: { type: 'message_delta', delta: { stop_reason: 'tool_use' } } }
    },
    async microcompact(messages: unknown[]) { return { messages } },
    async autocompact() { return { wasCompacted: false } },
    uuid: () => crypto.randomUUID(),
  } as unknown as QueryDeps
  const output = []
  for await (const event of query({
    messages, systemPrompt: asSystemPrompt([]), userContext: {}, systemContext: {},
    onMissingToolRetry: () => { retries++ },
    canUseTool: async () => ({ behavior: 'allow', updatedInput: {} }),
    toolUseContext: context, querySource: 'sdk', deps, maxTurns,
  })) output.push(event)
  assert.equal(retries, calls - 1)
  return { calls, transcript: JSON.stringify(output) }
}

test('missing tool blocks retry twice without saving retry instructions', async () => {
  for (const failures of [0, 1, 2, 3]) {
    const { calls, transcript } = await run(failures)
    assert.equal(calls, Math.min(failures + 1, 3))
    assert.match(transcript, failures === 3 ? /tool call could not be parsed/ : /recovered/)
    assert.doesNotMatch(transcript, /retry the tool call/)
  }
})

test('missing tool retries respect the turn limit', async () => {
  const { calls, transcript } = await run(3, 1)
  assert.equal(calls, 1)
  assert.match(transcript, /max_turns_reached/)
})
