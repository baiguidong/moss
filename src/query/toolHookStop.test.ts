import { expect, test } from 'bun:test'
import { clearRegisteredHooks, registerHookCallbacks } from '../bootstrap/state.js'
import { getEmptyToolPermissionContext, type ToolUseContext } from '../Tool.js'
import { query } from '../query.js'
import { FileReadTool } from '../tools/FileReadTool/FileReadTool.js'
import { createAssistantMessage, createUserMessage } from '../utils/messages.js'
import { asSystemPrompt } from '../utils/systemPromptType.js'
import type { QueryDeps } from './deps.js'

for (const mode of ['deny', 'fail', 'stream', 'denyOnly'] as const) {
  test(`PreToolUse retains the tool receipt and honors continuation on ${mode}`, async () => {
    const prev = process.env.MOSS_RUNTIME_ADVANCED_SETTINGS
    const deny = mode === 'deny' || mode === 'denyOnly'
    process.env.MOSS_RUNTIME_ADVANCED_SETTINGS = JSON.stringify({
      moss_streaming_tool_execution: mode === 'stream',
    })
    registerHookCallbacks({
      PreToolUse: [{
        matcher: 'Probe',
        hooks: [{
          type: 'callback',
          callback: async () => ({
            continue: mode === 'denyOnly',
            stopReason: 'stop after probe',
            hookSpecificOutput: {
              hookEventName: 'PreToolUse',
              permissionDecision: deny ? 'deny' : 'allow',
            },
          }),
        }],
      }],
    })
    try {
      let calls = 0
      let executions = 0
      const tool = {
        ...FileReadTool,
        name: 'Probe',
        validateInput: undefined,
        async call() {
          executions++
          if (mode === 'fail') throw new Error('failed probe')
          return { data: 'ok' }
        },
        mapToolResultToToolResultBlockParam() {
          return { type: 'tool_result', tool_use_id: 'probe', content: 'ok' }
        },
      }
      const messages = [createUserMessage({ content: 'inspect' })]
      const state = {
        toolPermissionContext: getEmptyToolPermissionContext(),
        mcp: { clients: [], tools: [] }, sessionHooks: new Map(),
      }
      const context = {
        options: {
          tools: [tool], commands: [], mainLoopModel: 'fixture', thinkingConfig: { type: 'disabled' },
          mcpClients: [], mcpResources: {}, isNonInteractiveSession: true,
          agentDefinitions: { activeAgents: [], allAgents: [] },
        },
        abortController: new AbortController(),
        getAppState: () => state, setAppState: () => {},
        setInProgressToolUseIDs: () => {}, setResponseLength: () => {},
        readFileState: new Map(), messages,
      } as unknown as ToolUseContext
      const deps = {
        async *callModel() {
          if (calls++) {
            yield createAssistantMessage({ content: 'continued' })
            return
          }
          yield createAssistantMessage({ content: [{
            type: 'tool_use', id: 'probe', name: 'Probe', input: { file_path: 'probe' },
          }] })
          if (mode === 'stream') {
            for (let i = 0; i < 100 && !executions; i++) await Bun.sleep(5)
            await Bun.sleep(10)
            yield { type: 'stream_event', event: { type: 'message_stop' } }
          }
        },
        async microcompact(messages: unknown[]) { return { messages } },
        async autocompact() { return { wasCompacted: false } },
        uuid: () => crypto.randomUUID(),
      } as unknown as QueryDeps
      const events = []
      for await (const event of query({
        messages, systemPrompt: asSystemPrompt([]), userContext: {}, systemContext: {},
        canUseTool: async (_tool, input) => ({ behavior: 'allow', updatedInput: input }),
        toolUseContext: context, querySource: 'sdk', deps, maxTurns: 2,
      })) events.push(event)
      const receipts = events.flatMap(e => e.type === 'user' && Array.isArray(e.message.content)
        ? e.message.content.filter((block: { type: string }) => block.type === 'tool_result') : [])
      expect(receipts).toHaveLength(1)
      expect(Boolean(receipts[0]?.is_error)).toBe(mode !== 'stream')
      expect(executions).toBe(deny ? 0 : 1)
      expect(calls).toBe(mode === 'denyOnly' ? 2 : 1)
      expect(events.filter(e => e.type === 'attachment' && e.attachment.type === 'hook_stopped_continuation'))
        .toHaveLength(mode === 'denyOnly' ? 0 : 1)
    } finally {
      clearRegisteredHooks()
      if (prev === undefined) delete process.env.MOSS_RUNTIME_ADVANCED_SETTINGS
      else process.env.MOSS_RUNTIME_ADVANCED_SETTINGS = prev
    }
  })
}
