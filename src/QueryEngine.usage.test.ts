import { afterEach, beforeEach, describe, expect, mock, spyOn, test } from 'bun:test'
import { mkdtemp, readFile, realpath, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { truncateRecap } from './utils/intl.js'

mock.module('color-diff-napi', () => ({ ColorDiff: {}, ColorFile: {}, getSyntaxTheme: () => ({}) }))

const { QueryEngine } = await import('./QueryEngine.js')
const { getCwdState, setCwdState } = await import('./bootstrap/state.js')
const { getDefaultAppState } = await import('./state/AppStateStore.js')
const { createStore } = await import('./state/store.js')
const { runWithSessionIdContext } = await import('./utils/sessionIdContext.js')
const { asSessionId } = await import('./types/ids.js')
const { resetProjectForTesting, flushSessionStorage } = await import('./utils/sessionStorage.js')
const { registerModelUsageEventListener } = await import('./utils/modelUsageEvents.js')
const { appendSessionRuntimeEvent } = await import('../ui/src/shared/assistant-usage-reconcile.mjs')
const { deriveContextUsage } = await import('../ui/src/renderer-react/lib/context-usage.js')

const envKeys = ['MOSS_CONFIG_DIR', 'MOSS_FEATURE_FLAG_OVERRIDES', 'MOSS_RUNTIME_ADVANCED_SETTINGS',
  'MOSS_MODEL_AUTH_TOKEN', 'MOSS_MODEL_BASE_URL', 'ANTHROPIC_API_KEY',
  'CLAUDE_CODE_TEST_FIXTURES_ROOT', 'VCR_RECORD', 'TEST_ENABLE_SESSION_PERSISTENCE',
  'CLAUDE_CODE_EAGER_FLUSH', 'MAX_STRUCTURED_OUTPUT_RETRIES',
  'CLAUDE_ENABLE_STREAM_WATCHDOG', 'CLAUDE_STREAM_IDLE_TIMEOUT_MS']
let previousEnv: Record<string, string | undefined>
let root: string
let previousMacro: unknown
let previousCwd: string
let fetchSpy: ReturnType<typeof spyOn> | undefined

beforeEach(async () => {
  previousEnv = Object.fromEntries(envKeys.map(key => [key, process.env[key]]))
  previousCwd = getCwdState()
  previousMacro = (globalThis as any).MACRO
  root = await mkdtemp(join(tmpdir(), 'moss-query-usage-'))
  Object.assign(process.env, { MOSS_CONFIG_DIR: root, MOSS_FEATURE_FLAG_OVERRIDES: '{}',
    MOSS_RUNTIME_ADVANCED_SETTINGS: '{"moss_context_compaction_strategy":"proactive"}',
    MOSS_MODEL_AUTH_TOKEN: 'fixture-token', MOSS_MODEL_BASE_URL: 'https://model.invalid',
    ANTHROPIC_API_KEY: 'fixture-key', CLAUDE_CODE_TEST_FIXTURES_ROOT: root, VCR_RECORD: '1',
    TEST_ENABLE_SESSION_PERSISTENCE: '1', CLAUDE_CODE_EAGER_FLUSH: '1' })
  ;(globalThis as any).MACRO = { VERSION: 'test' }
  resetProjectForTesting()
})

afterEach(async () => {
  setCwdState(previousCwd)
  fetchSpy?.mockRestore()
  fetchSpy = undefined
  await flushSessionStorage()
  resetProjectForTesting()
  for (const [key, value] of Object.entries(previousEnv)) {
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
  if (previousMacro === undefined) delete (globalThis as any).MACRO
  else (globalThis as any).MACRO = previousMacro
  await rm(root, { recursive: true, force: true })
})

const finalUsage = { input_tokens: 3, cache_read_input_tokens: 191_863,
  cache_creation_input_tokens: 2565, output_tokens: 1122,
  billing_usage: { source: 'oai_responses', semantic: 'openai', openai_usage: {
    prompt_tokens: 0, completion_tokens: 0, total_tokens: 195_553,
    prompt_tokens_details: { cached_tokens: 0 },
  } } }

async function responseStream(interrupted = false) {
  const events = [
    { type: 'message_start', message: { id: 'captured-response', type: 'message', role: 'assistant',
      model: 'gpt-6-sol', content: [], stop_reason: null, stop_sequence: null,
      usage: { input_tokens: 221_624, output_tokens: 0 } } },
    { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
    { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'first' } },
    { type: 'content_block_stop', index: 0 },
    { type: 'content_block_start', index: 1, content_block: { type: 'text', text: '' } },
    { type: 'content_block_delta', index: 1, delta: { type: 'text_delta', text: 'second' } },
    { type: 'content_block_stop', index: 1 },
    { type: 'message_delta', delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: finalUsage },
    { type: 'message_stop' },
  ]
  const encoded = new TextEncoder()
  return new Response(new ReadableStream({
    async start(controller) {
      for (const event of events) {
        if (interrupted && event.type === 'message_delta') {
          controller.enqueue(encoded.encode('event: error\ndata: {"type":"error","error":{"type":"api_error","message":"Fixture stream interrupted"}}\n\n'))
          break
        }
        if (event.type === 'message_delta') await new Promise(resolve => setTimeout(resolve, 160))
        controller.enqueue(encoded.encode(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`))
      }
      controller.close()
    },
  }), { headers: { 'content-type': 'text/event-stream', 'request-id': 'fixture-http-request' } })
}

function toolResponseStream(id: number, plain = false, inputTokens = 12) {
  const events = [
    { type: 'message_start', message: { id: 'msg-' + id, type: 'message', role: 'assistant',
      model: 'gpt-6-sol', content: [], stop_reason: null, usage: { input_tokens: inputTokens, output_tokens: 0 } } },
    { type: 'content_block_start', index: 0, content_block: plain ? { type: 'text', text: '' }
      : { type: 'tool_use', id: 'tool-' + id, name: 'StructuredOutput', input: {} } },
    { type: 'content_block_delta', index: 0, delta: plain ? { type: 'text_delta', text: 'ordinary text' }
      : { type: 'input_json_delta', partial_json: JSON.stringify({ value: String(id) }) } },
    { type: 'content_block_stop', index: 0 },
    { type: 'message_delta', delta: { stop_reason: plain ? 'end_turn' : 'tool_use' }, usage: { output_tokens: 5 } },
    { type: 'message_stop' },
  ]
  return new Response(events.map(e => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join(''),
    { headers: { 'content-type': 'text/event-stream' } })
}

test('the compact summary is on disk before the next model request', async () => {
  delete process.env.CLAUDE_CODE_EAGER_FLUSH
  const sessionId = asSessionId(randomUUID())
  let requests = 0
  let saved = ''
  fetchSpy = spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = new URL(String(input instanceof Request ? input.url : input)).pathname
    if (path.endsWith('/models')) return Response.json({ data: [] })
    if (path.endsWith('/count_tokens')) return Response.json({ input_tokens: 100 })
    if (!path.endsWith('/messages')) throw new Error('Unexpected request')
    if (++requests === 1) return toolResponseStream(requests, false, 995_000)
    if (requests === 2) return toolResponseStream(requests, true)
    if (String(init?.body).includes('ordinary text')) {
      saved = await readFile(join(root, `${sessionId}.jsonl`), 'utf8')
    }
    return toolResponseStream(requests, true)
  })
  await runWithSessionIdContext(sessionId, root, async () => {
    const store = createStore(getDefaultAppState())
    const engine = new QueryEngine({ cwd: root, tools: [], commands: [], mcpClients: [], agents: [],
      canUseTool: async (_, input) => ({ behavior: 'allow', updatedInput: input }),
      getAppState: store.getState, setAppState: store.setState, readFileCache: new Map() as any,
      userSpecifiedModel: 'gpt-6-sol', customSystemPrompt: 'Fixture', thinkingConfig: { type: 'disabled' } })
    for await (const _ of engine.submitMessage('history before compression')) { /* drain */ }
    expect(requests).toBe(3)
    expect(saved).toContain('"compact_boundary"')
    expect(saved).toContain('"isCompactSummary":true')
    expect(saved).toContain('ordinary text')
  })
})

test('a validated SDK model switch reaches the next request of the same turn', async () => {
  const models: string[] = []
  let selected = 'fixture-first'
  fetchSpy = spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = new URL(String(input instanceof Request ? input.url : input)).pathname
    if (path.endsWith('/models')) return Response.json({ data: [] })
    if (!path.endsWith('/messages')) throw new Error('Unexpected request')
    models.push(JSON.parse(String(init?.body)).model)
    selected = 'fixture-second'
    return toolResponseStream(models.length, models.length > 1)
  })
  await runWithSessionIdContext(asSessionId(randomUUID()), root, async () => {
    const store = createStore(getDefaultAppState())
    const engine = new QueryEngine({ cwd: root, tools: [], commands: [], mcpClients: [], agents: [],
      canUseTool: async (_, input) => ({ behavior: 'allow', updatedInput: input }),
      getAppState: store.getState, setAppState: store.setState, readFileCache: new Map() as any,
      userSpecifiedModel: selected, customSystemPrompt: 'Fixture', thinkingConfig: { type: 'disabled' } })
    for await (const _ of engine.submitMessage('switch fixture', { getUserSpecifiedModel: () => selected })) {
      // Consume the tool turn and its follow-up.
    }
    expect(models).toEqual(['fixture-first', 'fixture-second'])
  })
})

test('an existing session can answer after its working directory disappears', async () => {
  const cwd = await realpath(await mkdtemp(join(root, 'workspace-')))
  fetchSpy = spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL) => {
    const path = new URL(String(input instanceof Request ? input.url : input)).pathname
    if (path.endsWith('/models')) return Response.json({ data: [{ id: 'gpt-6-sol' }] })
    if (!path.endsWith('/messages')) throw new Error('Unexpected request')
    return responseStream()
  })
  await runWithSessionIdContext(asSessionId(randomUUID()), root, async () => {
    const store = createStore(getDefaultAppState())
    const create = () => new QueryEngine({
      cwd, tools: [], commands: [], mcpClients: [], agents: [],
      canUseTool: async (_, input) => ({ behavior: 'allow', updatedInput: input }),
      getAppState: store.getState, setAppState: store.setState, readFileCache: new Map() as any,
      userSpecifiedModel: 'gpt-6-sol', customSystemPrompt: 'Fixture system prompt',
      thinkingConfig: { type: 'disabled' },
    })
    const engine = create()
    for (const prompt of ['first', 'next']) {
      let result
      for await (const event of engine.submitMessage(prompt)) {
        if (event.type === 'result') result = event
      }
      expect(result?.subtype).toBe('success')
      if (prompt === 'first') await rm(cwd, { recursive: true })
    }
    await expect(create().submitMessage('new').next()).rejects.toThrow('does not exist')
  })
})

test('a prompt queued during the last tool turn stays available for the next submission', async () => {
  delete process.env.CLAUDE_CODE_EAGER_FLUSH
  const sessionId = asSessionId(randomUUID())
  const { enqueue, peek, removeByFilter } = await import('./utils/messageQueueManager.js')
  const { createSyntheticOutputTool } = await import('./tools/SyntheticOutputTool/SyntheticOutputTool.js')
  const built = createSyntheticOutputTool({ type: 'object' })
  if ('error' in built) throw new Error(built.error)
  const uuid = randomUUID()
  fetchSpy = spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL) => {
    const path = new URL(String(input instanceof Request ? input.url : input)).pathname
    if (path.endsWith('/models')) return Response.json({ data: [{ id: 'gpt-6-sol' }] })
    if (!path.endsWith('/messages')) throw new Error('Unexpected request')
    enqueue({ mode: 'prompt', value: 'follow-up', uuid })
    return toolResponseStream(1)
  })
  try {
    await runWithSessionIdContext(sessionId, root, async () => {
      const store = createStore(getDefaultAppState())
      const engine = new QueryEngine({ cwd: root, tools: [built.tool], commands: [], mcpClients: [], agents: [],
        maxTurns: 1, canUseTool: async (_, input) => ({ behavior: 'allow', updatedInput: input }),
        getAppState: store.getState, setAppState: store.setState, readFileCache: new Map() as any,
        userSpecifiedModel: 'gpt-6-sol', customSystemPrompt: 'Fixture system prompt', thinkingConfig: { type: 'disabled' } })
      let result
      for await (const event of engine.submitMessage('initial')) {
        if (event.type === 'result') {
          result = event
          const saved = await readFile(join(root, `${sessionId}.jsonl`), 'utf8')
          const entries = saved.split('\n').filter(Boolean).map(line => JSON.parse(line))
          expect(entries.filter(entry => entry.attachment?.type === 'max_turns_reached')).toHaveLength(1)
          expect(saved).toContain('"tool_result"')
        }
      }
      expect(result?.subtype).toBe('error_max_turns')
      expect(peek(cmd => cmd.uuid === uuid)?.value).toBe('follow-up')
    })
  } finally {
    removeByFilter(cmd => cmd.uuid === uuid)
  }
})

test('input stopped before prompt checks complete cannot leak into the next turn', async () => {
  const sessionId = asSessionId(randomUUID())
  await runWithSessionIdContext(sessionId, root, async () => {
    const store = createStore(getDefaultAppState())
    const abortController = new AbortController()
    const engine = new QueryEngine({ cwd: root, tools: [], commands: [], mcpClients: [], agents: [],
      abortController, canUseTool: async (_, input) => ({ behavior: 'allow', updatedInput: input }),
      getAppState: store.getState, setAppState: store.setState, readFileCache: new Map() as any,
      userSpecifiedModel: 'gpt-6-sol', customSystemPrompt: 'Fixture system prompt', thinkingConfig: { type: 'disabled' } })
    fetchSpy = spyOn(globalThis, 'fetch').mockImplementation(async () => responseStream())
    const recorded = mock(() => {})
    let result
    abortController.abort()
    for await (const event of engine.submitMessage('unchecked fixture', { onInputRecorded: recorded })) {
      if (event.type === 'result') result = event
    }
    expect(result).toMatchObject({ subtype: 'error_during_execution', num_turns: 0,
      errors: ['prompt_check: the turn was stopped before its prompt was checked'] })
    expect(fetchSpy).not.toHaveBeenCalled()
    expect(recorded).not.toHaveBeenCalled()
    expect(JSON.stringify(engine.getMessages())).not.toContain('unchecked fixture')
    const disk = await readFile(join(root, `${sessionId}.jsonl`), 'utf8')
    expect(disk).not.toContain('unchecked fixture')
    expect(disk).toContain('[Request interrupted by user]')
  })
})

test('recaps respect word boundaries and the 400 character limit', () => {
  const prefix = 'word '.repeat(78)
  expect(truncateRecap(prefix + 'BoundaryMarkerAfterLimit')).toBe(prefix.trimEnd() + '…')
  expect(truncateRecap('文'.repeat(400))).toBe('文'.repeat(400))
  expect(truncateRecap('x'.repeat(410))).toBe('x'.repeat(399) + '…')
  expect(truncateRecap('a'.repeat(397) + ' 👩‍💻 more')).toBe('a'.repeat(397) + '…')
  expect(Array.from(truncateRecap('完成'.repeat(210))).length).toBeLessThanOrEqual(400)
})

test('the next print turn sees messages appended after API error recovery', async () => {
  const { createAssistantAPIErrorMessage, createUserMessage } = await import('./utils/messages.js')
  const { default: cost } = await import('./commands/cost/index.js')
  const store = createStore(getDefaultAppState())
  const history = [createUserMessage({ content: 'Earlier question' }), createAssistantAPIErrorMessage({ content: 'Rejected' })]
  await runWithSessionIdContext(asSessionId(randomUUID()), root, async () => {
    const engine = new QueryEngine({ cwd: root, tools: [], commands: [cost], mcpClients: [], agents: [],
      initialMessages: history, canUseTool: async (_, input) => ({ behavior: 'allow', updatedInput: input }),
      getAppState: store.getState, setAppState: store.setState, readFileCache: new Map() as any,
      userSpecifiedModel: 'fixture', customSystemPrompt: 'Fixture', thinkingConfig: { type: 'disabled' } })
    for await (const _ of engine.submitMessage('/cost')) { /* drain */ }
    expect(JSON.stringify(history)).toContain('<command-name>/cost</command-name>')
    expect(history.some(m => m.type === 'assistant' && m.isApiErrorMessage)).toBe(false)
    expect(history[0]?.message.content).toBe('Earlier question')
  })
})

test('unknown SDK commands reach the model intact, while unavailable built-ins stay local', async () => {
  const requests: string[] = []
  fetchSpy = spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = new URL(String(input instanceof Request ? input.url : input)).pathname
    if (path.endsWith('/models')) return Response.json({ data: [] })
    if (!path.endsWith('/messages')) throw new Error('Unexpected request')
    requests.push(JSON.stringify(JSON.parse(String(init?.body)).messages))
    return toolResponseStream(requests.length, true)
  })
  await runWithSessionIdContext(asSessionId(randomUUID()), root, async () => {
    const store = createStore(getDefaultAppState())
    const engine = new QueryEngine({ cwd: root, tools: [], commands: [], mcpClients: [], agents: [],
      canUseTool: async (_, input) => ({ behavior: 'allow', updatedInput: input }),
      getAppState: store.getState, setAppState: store.setState, readFileCache: new Map() as any,
      userSpecifiedModel: 'fixture', customSystemPrompt: 'Fixture', thinkingConfig: { type: 'disabled' } })
    const input = '/missing-sdk-fixture arg  two'
    for await (const _ of engine.submitMessage([{ type: 'text', text: input }])) { /* drain */ }
    for await (const _ of engine.submitMessage('/clear')) { /* command unavailable */ }
    expect(requests).toHaveLength(1)
    expect(requests[0]).toContain(input)
  })
})

test('headless reset replaces history in place and retains MCP without an empty assistant turn', async () => {
  const { default: clear } = await import('./commands/clear/index.js')
  const { createUserMessage } = await import('./utils/messages.js')
  const { getSessionId, getSessionEngineDir, switchSession } = await import('./bootstrap/state.js')
  const original = getSessionId()
  const dir = getSessionEngineDir()
  const before = asSessionId(randomUUID())
  const store = createStore(getDefaultAppState())
  const mcp = store.getState().mcp
  const history = [createUserMessage({ content: 'before reset' })]
  expect(clear.supportsNonInteractive).toBe(true)
  switchSession(before, root)
  try {
    const engine = new QueryEngine({ cwd: root, tools: [], commands: [clear], mcpClients: [], agents: [],
      initialMessages: history, canUseTool: async (_, input) => ({ behavior: 'allow', updatedInput: input }),
      getAppState: store.getState, setAppState: store.setState, readFileCache: new Map() as any,
      userSpecifiedModel: 'fixture', customSystemPrompt: 'Fixture', thinkingConfig: { type: 'disabled' } })
    const events = []
    for await (const event of engine.submitMessage('/reset')) events.push(event)
    expect(getSessionId()).not.toBe(before)
    expect(events.at(-1)).toMatchObject({ type: 'result', subtype: 'success', result: '', session_id: getSessionId() })
    expect(events.some(event => event.type === 'assistant')).toBe(false)
    expect(JSON.stringify(history)).not.toContain('before reset')
    expect(JSON.stringify(history)).toContain('<command-name>/clear</command-name>')
    expect(store.getState().mcp).toBe(mcp)
  } finally {
    switchSession(original, dir)
  }
})

test('headless skill failures return an explanation and respect user invocation limits', async () => {
  const calls: string[] = []
  const commands = ['restricted', 'broken'].map(name => ({
    name, type: 'prompt' as const, description: 'Fixture skill', source: 'builtin' as const,
    progressMessage: 'Fixture', contentLength: 10, userInvocable: name !== 'restricted',
    async getPromptForCommand(): Promise<never> {
      calls.push(name)
      throw new Error('Fixture expansion failed')
    },
  }))
  await runWithSessionIdContext(asSessionId(randomUUID()), root, async () => {
    const store = createStore(getDefaultAppState())
    const engine = new QueryEngine({ cwd: root, tools: [], commands, mcpClients: [], agents: [],
      canUseTool: async () => ({ behavior: 'deny', message: 'Unavailable' }),
      getAppState: store.getState, setAppState: store.setState, readFileCache: new Map() as any,
      userSpecifiedModel: 'fixture', customSystemPrompt: 'Fixture', thinkingConfig: { type: 'disabled' } })
    const results = []
    for (const command of commands) {
      for await (const message of engine.submitMessage('/' + command.name)) {
        if (message.type === 'result' && message.subtype === 'success') results.push(message.result)
      }
    }
    expect(calls).toEqual(['broken'])
    expect(results).toEqual([expect.stringContaining('only be invoked by Moss'), 'Fixture expansion failed'])
  })
})

test('local command output is on disk when the SDK reports success', async () => {
  delete process.env.CLAUDE_CODE_EAGER_FLUSH
  const sessionId = asSessionId(randomUUID())
  const { default: cost } = await import('./commands/cost/index.js')
  await runWithSessionIdContext(sessionId, root, async () => {
    const store = createStore(getDefaultAppState())
    const engine = new QueryEngine({ cwd: root, tools: [], commands: [cost], mcpClients: [], agents: [],
      canUseTool: async (_, input) => ({ behavior: 'allow', updatedInput: input }),
      getAppState: store.getState, setAppState: store.setState, readFileCache: new Map() as any,
      userSpecifiedModel: 'gpt-6-sol', customSystemPrompt: 'Fixture system prompt', thinkingConfig: { type: 'disabled' } })
    let saved
    for await (const event of engine.submitMessage('/cost')) {
      if (event.type !== 'result') continue
      expect(event.subtype).toBe('success')
      saved = await readFile(join(root, `${sessionId}.jsonl`), 'utf8')
    }
    expect(saved).toContain('<command-name>/cost</command-name>')
    expect(saved).toContain('<local-command-stdout>')
  })
})

for (const limit of ['budget', 'schema']) {
  test(`the ${limit} limit result is sent after the last message is on disk`, async () => {
    delete process.env.CLAUDE_CODE_EAGER_FLUSH
    process.env.MAX_STRUCTURED_OUTPUT_RETRIES = '1'
    const sessionId = asSessionId(randomUUID())
    const { createSyntheticOutputTool } = await import('./tools/SyntheticOutputTool/SyntheticOutputTool.js')
    const jsonSchema = { type: 'object', properties: { value: { type: 'number' } }, required: ['value'] }
    const built = createSyntheticOutputTool(jsonSchema)
    if ('error' in built) throw new Error(built.error)
    const budget = limit === 'budget'
    // VCR buffers the entire stream and charges it before the first event.
    // Deliver the mocked stream as it arrives, like the CLI.
    const vcr = await import('./services/vcr.js')
    const directStream: typeof vcr.withStreamingVCR = (_messages, generate) => generate()
    using stream = spyOn(vcr, 'withStreamingVCR').mockImplementation(directStream)
    const { getTotalCost } = await import('./cost-tracker.js')
    fetchSpy = spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL) => {
      const path = new URL(String(input instanceof Request ? input.url : input)).pathname
      if (path.endsWith('/models')) return Response.json({ data: [{ id: 'gpt-6-sol' }] })
      if (!path.endsWith('/messages')) throw new Error('Unexpected request')
      return toolResponseStream(1, budget)
    })
    await runWithSessionIdContext(sessionId, root, async () => {
      const store = createStore(getDefaultAppState())
      const engine = new QueryEngine({ cwd: root, commands: [], mcpClients: [], agents: [],
        ...(budget ? { tools: [], maxBudgetUsd: getTotalCost() + 0.000001 } : { tools: [built.tool], jsonSchema }),
        canUseTool: async (_, input) => ({ behavior: 'allow', updatedInput: input }),
        getAppState: store.getState, setAppState: store.setState, readFileCache: new Map() as any,
        userSpecifiedModel: 'gpt-6-sol', customSystemPrompt: 'Fixture system prompt', thinkingConfig: { type: 'disabled' } })
      let saved
      for await (const event of engine.submitMessage('initial')) {
        if (event.type !== 'result') continue
        expect(event.subtype).toBe(budget ? 'error_max_budget_usd' : 'error_max_structured_output_retries')
        saved = await readFile(join(root, `${sessionId}.jsonl`), 'utf8')
      }
      expect(saved).toContain(budget ? 'ordinary text' : '"tool_result"')
    })
  })
}

test('replay acknowledges a client prompt even when pasted text contains command output tags', async () => {
  fetchSpy = spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL) => {
    const path = new URL(String(input instanceof Request ? input.url : input)).pathname
    if (path.endsWith('/models')) return Response.json({ data: [{ id: 'gpt-6-sol' }] })
    if (!path.endsWith('/messages')) throw new Error('Unexpected request')
    return toolResponseStream(1, true)
  })
  await runWithSessionIdContext(asSessionId(randomUUID()), root, async () => {
    const store = createStore(getDefaultAppState())
    const engine = new QueryEngine({ cwd: root, tools: [], commands: [], mcpClients: [], agents: [],
      replayUserMessages: true, canUseTool: async () => ({ behavior: 'allow', updatedInput: {} }),
      getAppState: store.getState, setAppState: store.setState, readFileCache: new Map() as any,
      userSpecifiedModel: 'gpt-6-sol', customSystemPrompt: 'Fixture system prompt', thinkingConfig: { type: 'disabled' } })
    const prompt = 'explain <bash-stdout>example</bash-stdout>'
    const uuid = randomUUID()
    const replays = []
    for await (const event of engine.submitMessage(prompt, { uuid })) {
      if (event.type === 'user') replays.push(event)
    }
    expect(replays).toHaveLength(1)
    expect(replays[0]).toMatchObject({ uuid, isReplay: true, message: { content: prompt } })
    for await (const event of engine.submitMessage(prompt, { uuid: randomUUID(), uuidFromClient: false })) {
      expect(event.type).not.toBe('user')
    }
  })
})

describe('SDK final usage end-to-end', () => {
  test('SSE pings and comments keep the gateway stream alive before the next model event', async () => {
    process.env.CLAUDE_ENABLE_STREAM_WATCHDOG = '1'
    process.env.CLAUDE_STREAM_IDLE_TIMEOUT_MS = '200'
    let requests = 0
    fetchSpy = spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL) => {
      const path = new URL(String(input instanceof Request ? input.url : input)).pathname
      if (path.endsWith('/models')) return Response.json({ data: [{ id: 'gpt-6-sol' }] })
      if (!path.endsWith('/messages')) throw new Error('Unexpected request')
      if (++requests > 1) return new Response(null, { status: 204 })
      const reply = toolResponseStream(1, true)
      const frames = (await reply.text()).split('\n\n')
      const encoder = new TextEncoder()
      return new Response(new ReadableStream({
        async start(controller) {
          controller.enqueue(encoder.encode(frames.shift() + '\n\n'))
          for (const heartbeat of [': keep-alive\n\n', 'event: ping\ndata: {"type":"ping"}\n\n']) {
            for (let i = 0; i < 5; i++) {
              await new Promise(resolve => setTimeout(resolve, 50))
              controller.enqueue(encoder.encode(heartbeat))
            }
          }
          controller.enqueue(encoder.encode(frames.join('\n\n')))
          controller.close()
        },
      }), { headers: reply.headers })
    })
    await runWithSessionIdContext(asSessionId(randomUUID()), root, async () => {
      const store = createStore(getDefaultAppState())
      const engine = new QueryEngine({ cwd: root, tools: [], commands: [], mcpClients: [], agents: [],
        canUseTool: async () => ({ behavior: 'allow', updatedInput: {} }),
        getAppState: store.getState, setAppState: store.setState, readFileCache: new Map() as any,
        userSpecifiedModel: 'gpt-6-sol', customSystemPrompt: 'Fixture system prompt',
        thinkingConfig: { type: 'disabled' } })
      let result
      for await (const message of engine.submitMessage('keep alive')) {
        if (message.type === 'result') result = message
      }
      expect(requests).toBe(1)
      expect(result).toMatchObject({ is_error: false, result: 'ordinary text' })
    })
  })

  test('malformed fallback JSON reports a gateway problem without exposing the body', async () => {
    let requests = 0
    fetchSpy = spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL) => {
      const path = new URL(String(input instanceof Request ? input.url : input)).pathname
      if (path.endsWith('/models')) return Response.json({ data: [{ id: 'gpt-6-sol' }] })
      if (!path.endsWith('/messages')) throw new Error('Unexpected request')
      if (++requests === 1) return new Response(null, { status: 204 })
      return new Response('<private>gateway details', { headers: { 'content-type': 'application/json' } })
    })
    await runWithSessionIdContext(asSessionId(randomUUID()), root, async () => {
      const store = createStore(getDefaultAppState())
      const engine = new QueryEngine({ cwd: root, tools: [], commands: [], mcpClients: [], agents: [],
        canUseTool: async () => ({ behavior: 'allow', updatedInput: {} }),
        getAppState: store.getState, setAppState: store.setState, readFileCache: new Map() as any,
        userSpecifiedModel: 'gpt-6-sol', customSystemPrompt: 'Fixture system prompt',
        thinkingConfig: { type: 'disabled' } })
      const emitted = []
      for await (const message of engine.submitMessage('broken gateway')) emitted.push(message)
      expect(requests).toBe(2)
      const result = emitted.find(message => message.type === 'result')
      expect(result).toMatchObject({ is_error: true })
      expect(JSON.stringify(result)).toContain('non-streaming')
      expect(JSON.stringify(result)).toContain('proxy')
      expect(JSON.stringify(emitted)).not.toMatch(/<private>|JSON Parse error|Unexpected token/i)
    })
  })

  test('a completed block retracted by fallback stays out of SDK history and the transcript', async () => {
    // VCR buffers the entire stream and fires the fallback callback before
    // the first block reaches the consumer. Exercise live event ordering.
    const vcr = await import('./services/vcr.js')
    const live = spyOn(vcr, 'withStreamingVCR').mockImplementation(
      (...[, stream]: Parameters<typeof vcr.withStreamingVCR>) => stream(),
    )
    let requests = 0
    const sessionId = asSessionId(randomUUID())
    fetchSpy = spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL) => {
      const path = new URL(String(input instanceof Request ? input.url : input)).pathname
      if (path.endsWith('/models')) return Response.json({ data: [] })
      if (!path.endsWith('/messages')) throw new Error('Unexpected request')
      if (++requests > 1) return Response.json({
        id: 'replacement', type: 'message', role: 'assistant', model: 'gpt-6-sol',
        content: [{ type: 'text', text: 'recovered answer' }], stop_reason: 'end_turn',
        usage: { input_tokens: 82, output_tokens: 12 },
      })
      const stream = toolResponseStream(1, true)
      const events = (await stream.text()).split('\n\n').slice(0, 4)
      events.push('event: error\ndata: {"type":"error","error":{"type":"invalid_request_error","message":"fixture"}}')
      return new Response(events.join('\n\n') + '\n\n', { headers: stream.headers })
    })
    await runWithSessionIdContext(sessionId, root, async () => {
      const store = createStore(getDefaultAppState())
      const history: NonNullable<ConstructorParameters<typeof QueryEngine>[0]['initialMessages']> = []
      const engine = new QueryEngine({ cwd: root, tools: [], commands: [], mcpClients: [], agents: [],
        initialMessages: history, canUseTool: async () => ({ behavior: 'allow', updatedInput: {} }),
        getAppState: store.getState, setAppState: store.setState, readFileCache: new Map() as any,
        userSpecifiedModel: 'gpt-6-sol', customSystemPrompt: 'Fixture', thinkingConfig: { type: 'disabled' } })
      const events = []
      try {
        for await (const event of engine.submitMessage('recover')) events.push(event)
      } finally {
        live.mockRestore()
      }
      expect(requests).toBe(2)
      expect(events.at(-1)).toMatchObject({ type: 'result', result: 'recovered answer' })
      const transcript = await readFile(join(root, `${sessionId}.jsonl`), 'utf8')
      for (const output of [JSON.stringify(history), transcript, JSON.stringify(events)]) {
        expect(output).toContain('recovered answer')
        expect(output).not.toContain('ordinary text')
      }
    })
  })

  for (const ending of ['interrupt', 'fallback', 'missing-stop']) {
    test(`closes partial SDK events once on ${ending}`, async () => {
      const abortController = new AbortController()
      let requests = 0
      fetchSpy = spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL) => {
        const path = new URL(String(input instanceof Request ? input.url : input)).pathname
        if (path.endsWith('/models')) return Response.json({ data: [{ id: 'gpt-6-sol' }] })
        if (!path.endsWith('/messages')) throw new Error('Unexpected request')
        if (++requests > 1) return Response.json({
          id: 'recovered', type: 'message', role: 'assistant', model: 'gpt-6-sol',
          content: [{ type: 'text', text: 'fallback' }], stop_reason: 'end_turn',
          usage: { input_tokens: 82, output_tokens: 12 },
        })
        const stream = toolResponseStream(1, true)
        const events = (await stream.text()).split('\n\n').slice(0, ending === 'missing-stop' ? 5 : 3)
        if (ending === 'fallback') events.push('event: error\ndata: {"type":"error","error":{"type":"api_error","message":"failure"}}')
        const body = events.join('\n\n') + '\n\n'
        // VCR buffers the stream, so interrupt on the next read, after the text.
        if (ending === 'interrupt') return new Response(new ReadableStream({
          start(controller) { controller.enqueue(new TextEncoder().encode(body)) },
          pull(controller) { abortController.abort(); controller.close() },
        }, { highWaterMark: 0 }), { headers: stream.headers })
        return new Response(body, { headers: stream.headers })
      })
      await runWithSessionIdContext(asSessionId(randomUUID()), root, async () => {
        const store = createStore(getDefaultAppState())
        const engine = new QueryEngine({ cwd: root, tools: [], commands: [], mcpClients: [], agents: [],
          canUseTool: async () => ({ behavior: 'allow', updatedInput: {} }),
          getAppState: store.getState, setAppState: store.setState, readFileCache: new Map() as any,
          userSpecifiedModel: 'gpt-6-sol', customSystemPrompt: 'Fixture system prompt',
          thinkingConfig: { type: 'disabled' }, includePartialMessages: true, abortController })
        const order = []
        let result
        for await (const message of engine.submitMessage('test stream')) {
          if (message.type === 'stream_event') {
            order.push(message.event.type)
            if (message.event.type === 'content_block_stop') expect(message.event.index).toBe(0)
          }
          if (message.type === 'assistant') order.push(message.message.id)
          if (message.type === 'result') result = message
        }
        expect(order).toEqual(['message_start', 'content_block_start', 'content_block_delta',
          ...(ending === 'fallback' ? ['content_block_stop', 'message_stop', 'recovered']
            : ['msg-1', 'content_block_stop', 'message_delta', 'message_stop'])])
        expect(requests).toBe(ending === 'fallback' ? 2 : 1)
        expect(result?.usage).toMatchObject(ending === 'interrupt' ? { input_tokens: 0, output_tokens: 0 }
          : ending === 'fallback' ? { input_tokens: 94, output_tokens: 12 } : { input_tokens: 12, output_tokens: 5 })
      })
    })
  }

  for (const status of [204, 404]) {
    test(`counts a multi-block non-streaming fallback once after HTTP ${status}`, async () => {
      let requests = 0
      fetchSpy = spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL) => {
        const path = new URL(String(input instanceof Request ? input.url : input)).pathname
        if (path.endsWith('/models')) return Response.json({ data: [{ id: 'gpt-6-sol' }] })
        if (!path.endsWith('/messages')) throw new Error('Unexpected request')
        if (++requests === 1) return new Response(null, { status })
        if (requests === 2) return Response.json({
          id: 'fallback', type: 'message', role: 'assistant', model: 'gpt-6-sol',
          content: [{ type: 'text', text: 'first' }, { type: 'text', text: 'second' }],
          stop_reason: 'end_turn', stop_sequence: null,
          usage: { input_tokens: 82, output_tokens: 12, cache_creation_input_tokens: 69, cache_read_input_tokens: 600 },
        })
        return toolResponseStream(requests, true)
      })
      await runWithSessionIdContext(asSessionId(randomUUID()), root, async () => {
        const store = createStore(getDefaultAppState())
        const engine = new QueryEngine({ cwd: root, tools: [], commands: [], mcpClients: [], agents: [],
          canUseTool: async () => ({ behavior: 'allow', updatedInput: {} }),
          getAppState: store.getState, setAppState: store.setState, readFileCache: new Map() as any,
          userSpecifiedModel: 'gpt-6-sol', customSystemPrompt: 'Fixture system prompt',
          thinkingConfig: { type: 'disabled' }, plainConversation: status === 404, includePartialMessages: status === 204 })
        for (const turn of [0, 1]) {
          let result
          for await (const event of engine.submitMessage('turn ' + turn)) {
            if (event.type === 'result') result = event
          }
          expect(requests).toBe(2 + turn)
          expect(result).toMatchObject({ subtype: 'success', usage: {
            input_tokens: 82 + 12 * turn, output_tokens: 12 + 5 * turn,
            cache_creation_input_tokens: 69, cache_read_input_tokens: 600,
          } })
        }
      })
    })
  }

  test('each schema turn ends on its own validated result without another request', async () => {
    const { createSyntheticOutputTool } = await import('./tools/SyntheticOutputTool/SyntheticOutputTool.js')
    const jsonSchema = { type: 'object', properties: { value: { type: 'string' } }, required: ['value'] }
    const built = createSyntheticOutputTool(jsonSchema)
    if ('error' in built) throw new Error(built.error)
    let requests = 0
    fetchSpy = spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL) => {
      const path = new URL(String(input instanceof Request ? input.url : input)).pathname
      if (path.endsWith('/models')) return Response.json({ data: [{ id: 'gpt-6-sol' }] })
      if (!path.endsWith('/messages')) throw new Error('Unexpected request')
      const id = ++requests
      return toolResponseStream(id, id === 2)
    })
    await runWithSessionIdContext(asSessionId(randomUUID()), root, async () => {
      const store = createStore(getDefaultAppState())
      const engine = new QueryEngine({ cwd: root, tools: [built.tool], commands: [], mcpClients: [], agents: [],
        jsonSchema, maxTurns: 3, canUseTool: async (_, input) => ({ behavior: 'allow', updatedInput: input }),
        getAppState: store.getState, setAppState: store.setState, readFileCache: new Map() as any,
        userSpecifiedModel: 'gpt-6-sol', customSystemPrompt: 'Fixture system prompt', thinkingConfig: { type: 'disabled' } })
      for (const count of [1, 3]) {
        let result
        for await (const event of engine.submitMessage('turn ' + count)) {
          if (event.type === 'result') result = event
        }
        expect(requests).toBe(count)
        expect(result).toMatchObject({ subtype: 'success', is_error: false, num_turns: count === 1 ? 2 : 3,
          structured_output: { value: String(count) }, result: JSON.stringify({ value: String(count) }) })
      }
    })
  })

  for (const includePartialMessages of [true, false]) {
    test(`SDK, UI, transcript and ledger agree with partial messages ${includePartialMessages}`, async () => {
      delete process.env.CLAUDE_CODE_EAGER_FLUSH
      let transcriptAtDispatch = ''
      fetchSpy = spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
        const url = String(input instanceof Request ? input.url : input)
        const pathname = new URL(url).pathname
        if (pathname.endsWith('/models')) return Response.json({ data: [{ id: 'gpt-6-sol' }] })
        if (pathname.endsWith('/messages')) {
          transcriptAtDispatch = await readFile(join(root, `${sessionId}.jsonl`), 'utf8').catch(() => '')
          return responseStream()
        }
        throw new Error(`Unexpected fixture network request: ${url}`)
      })
      const sessionId = asSessionId(randomUUID())
      const receipts: any[] = []
      const stopListening = registerModelUsageEventListener(sessionId, event => receipts.push(event))
      try {
        await runWithSessionIdContext(sessionId, root, async () => {
          const store = createStore(getDefaultAppState())
          const engine = new QueryEngine({ cwd: root, tools: [], commands: [], mcpClients: [], agents: [],
            canUseTool: async () => ({ behavior: 'allow', updatedInput: {} }),
            getAppState: store.getState, setAppState: store.setState, readFileCache: new Map() as any,
            userSpecifiedModel: 'gpt-6-sol', customSystemPrompt: 'Fixture system prompt',
            thinkingConfig: { type: 'disabled' }, includePartialMessages })
          let history: any[] = []
          const emitted: any[] = []
          for await (const message of engine.submitMessage('fixture request')) {
            const wireMessage = JSON.parse(JSON.stringify(message))
            emitted.push(wireMessage)
            history = appendSessionRuntimeEvent(history, wireMessage)
            if (message.type === 'result') {
              const saved = await readFile(join(root, `${sessionId}.jsonl`), 'utf8')
              const entries = saved.split('\n').filter(Boolean).map(line => JSON.parse(line))
              expect(entries.filter(entry => entry.type === 'assistant')).toHaveLength(2)
            }
          }
          expect(transcriptAtDispatch.split('\n').filter(Boolean).map(line => JSON.parse(line)))
            .toContainEqual(expect.objectContaining({
              type: 'user', message: expect.objectContaining({ content: 'fixture request' }),
            }))
          expect(emitted.filter(message => message.type === 'assistant')).toHaveLength(2)
          for (const assistant of history.filter(message => message.type === 'assistant')) {
            expect(assistant.message).toMatchObject({ stop_reason: 'end_turn', usage: {
              input_tokens: 3, cache_read_input_tokens: 191_863,
              cache_creation_input_tokens: 2565, output_tokens: 1122,
            } })
          }
          expect(deriveContextUsage(history, null)).toMatchObject({ used: 195_553, outputTokens: 1122 })
          const result = emitted.findLast(message => message.type === 'result')
          expect(result?.subtype).toBe('success')
          expect(result?.usage).toMatchObject({ input_tokens: 3, cache_read_input_tokens: 191_863,
            cache_creation_input_tokens: 2565, output_tokens: 1122 })
          expect(result?.modelUsage['gpt-6-sol'].contextWindow).toBe(200_000)
          const transcript = (await readFile(join(root, `${sessionId}.jsonl`), 'utf8'))
            .split('\n').filter(Boolean).map(line => JSON.parse(line))
          const assistants = transcript.filter(message => message.type === 'assistant')
          expect(assistants).toHaveLength(2)
          for (const assistant of assistants) expect(assistant.message.usage).toMatchObject({
            input_tokens: 3, cache_read_input_tokens: 191_863, cache_creation_input_tokens: 2565, output_tokens: 1122,
          })
          expect(receipts).toHaveLength(1)
          expect(receipts[0]).toMatchObject({ inputTokens: 3, cacheReadTokens: 191_863,
            cacheWriteTokens: 2565, outputTokens: 1122 })
        })
      } finally {
        stopListening()
      }
    }, 30_000)
  }

  test('keeps partial content and the API error when a stream ends without final usage', async () => {
    process.env.MOSS_RUNTIME_ADVANCED_SETTINGS = '{"moss_disable_nonstreaming_fallback":true}'
    fetchSpy = spyOn(globalThis, 'fetch').mockImplementation(async input => {
      const url = String(input instanceof Request ? input.url : input)
      const pathname = new URL(url).pathname
      if (pathname.endsWith('/models')) return Response.json({ data: [{ id: 'gpt-6-sol' }] })
      if (pathname.endsWith('/messages')) return responseStream(true)
      throw new Error(`Unexpected fixture network request: ${url}`)
    })
    const sessionId = asSessionId(randomUUID())
    await runWithSessionIdContext(sessionId, root, async () => {
      const store = createStore(getDefaultAppState())
      const engine = new QueryEngine({ cwd: root, tools: [], commands: [], mcpClients: [], agents: [],
        canUseTool: async () => ({ behavior: 'allow', updatedInput: {} }),
        getAppState: store.getState, setAppState: store.setState, readFileCache: new Map() as any,
        userSpecifiedModel: 'gpt-6-sol', customSystemPrompt: 'Fixture system prompt',
        thinkingConfig: { type: 'disabled' }, includePartialMessages: false })
      const emitted = []
      for await (const message of engine.submitMessage('fixture interrupted request')) emitted.push(message)
      const assistants = emitted.filter(message => message.type === 'assistant')
      expect(assistants.some(message => message.message.model === '<synthetic>')).toBe(true)
      const partials = assistants.filter(message => message.message.id === 'captured-response')
      expect(partials).toHaveLength(2)
      for (const partial of partials) expect(partial.message.usage.input_tokens).toBe(221_624)
      await flushSessionStorage()
      const transcript = (await readFile(join(root, `${sessionId}.jsonl`), 'utf8'))
        .split('\n').filter(Boolean).map(line => JSON.parse(line))
      expect(transcript.filter(message => message.type === 'assistant'
        && message.message.id === 'captured-response')).toHaveLength(2)
    })
  }, 30_000)
})
