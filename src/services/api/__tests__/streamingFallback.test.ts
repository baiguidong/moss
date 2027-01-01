import { afterEach, beforeEach, describe, expect, spyOn, test } from 'bun:test'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { getEmptyToolPermissionContext } from '../../../Tool.js'
import { ToolSearchTool } from '../../../tools/ToolSearchTool/ToolSearchTool.js'
import { FileReadTool } from '../../../tools/FileReadTool/FileReadTool.js'
import { createAssistantMessage, createUserMessage } from '../../../utils/messages.js'
import { asSystemPrompt } from '../../../utils/systemPromptType.js'
import { queryModelWithStreaming } from '../claude.js'
import { getAnthropicClient } from '../client.js'
import { validateModel } from '../../../utils/model/validateModel.js'
import * as settings from '../../../utils/settings/settings.js'
import { RetryBudget } from '../retryBudget.js'
import { normalizeMessages } from '../../../utils/messages.js'
import type { AdvancedSettings } from '../../../../packages/direct-connect-protocol/src/index.js'
import { clearBetasCaches } from '../../../utils/betas.js'

const envKeys = [
  'API_TIMEOUT_MS',
  'CLAUDE_CODE_DISABLE_EXPERIMENTAL_BETAS',
  'ENABLE_TOOL_SEARCH',
  'CLAUDE_CODE_ALWAYS_ENABLE_EFFORT', 'CLAUDE_CODE_EFFORT_LEVEL', 'CLAUDE_CODE_EXTRA_BODY',
  'CLAUDE_CODE_MAX_RETRIES',
  'MOSS_CONFIG_DIR', 'MOSS_FEATURE_FLAG_OVERRIDES', 'MOSS_RUNTIME_ADVANCED_SETTINGS',
  'CLAUDE_CODE_DISABLE_NONSTREAMING_FALLBACK', 'MOSS_MODEL_AUTH_TOKEN',
  'MOSS_MODEL_BASE_URL', 'ANTHROPIC_API_KEY', 'ANTHROPIC_BETAS',
  'CLAUDE_CODE_TEST_FIXTURES_ROOT', 'VCR_RECORD',
]
let originalEnv: Record<string, string | undefined>
const testGlobal = globalThis as typeof globalThis & { MACRO?: { VERSION: string } }
let originalMacro: typeof testGlobal.MACRO
let configDir: string
let fetchSpy: ReturnType<typeof spyOn<typeof globalThis, 'fetch'>> | undefined

beforeEach(async () => {
  originalEnv = Object.fromEntries(envKeys.map(key => [key, process.env[key]]))
  originalMacro = testGlobal.MACRO
  configDir = await mkdtemp(join(tmpdir(), 'moss-streaming-fallback-'))
  process.env.MOSS_CONFIG_DIR = configDir
  // Always consume fixture HTTP responses instead of a prior VCR recording.
  process.env.CLAUDE_CODE_TEST_FIXTURES_ROOT = configDir
  process.env.VCR_RECORD = '1'
  process.env.MOSS_MODEL_AUTH_TOKEN = 'fixture-token'
  process.env.MOSS_MODEL_BASE_URL = 'https://model.invalid'
  process.env.ANTHROPIC_API_KEY = 'fixture-key'
  process.env.MOSS_FEATURE_FLAG_OVERRIDES = '{}'
  delete process.env.CLAUDE_CODE_DISABLE_NONSTREAMING_FALLBACK
  testGlobal.MACRO = { VERSION: 'test' }
})

test('token counting bounds each attempt without extending a shorter timeout or limiting chat', async () => {
  const client = (source: string) => getAnthropicClient({ maxRetries: 1, model: 'sonnet', source })
  delete process.env.API_TIMEOUT_MS
  expect((await client('count_tokens')).timeout).toBe(24_000)
  expect((await client('sdk')).timeout).toBe(600_000)
  process.env.API_TIMEOUT_MS = '1200'
  expect((await client('count_tokens')).timeout).toBe(1200)
})

afterEach(async () => {
  fetchSpy?.mockRestore()
  for (const [key, value] of Object.entries(originalEnv)) {
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
  if (originalMacro === undefined) delete testGlobal.MACRO
  else testGlobal.MACRO = originalMacro
  await rm(configDir, { recursive: true, force: true })
  clearBetasCaches()
})

const responseMessage = {
  id: 'fixture-message', type: 'message', role: 'assistant', model: 'fixture-model',
  content: [{ type: 'text', text: 'Both PDFs are ready.' }],
  stop_reason: 'end_turn', stop_sequence: null,
  usage: { input_tokens: 10, output_tokens: 5 },
}
const messageStart = {
  type: 'message_start', message: { ...responseMessage, content: [], stop_reason: null },
}
const toolStart = {
  type: 'content_block_start', index: 0,
  content_block: { type: 'tool_use', id: 'fixture-tool', name: 'Bash', input: {} },
}
const toolInput = {
  type: 'content_block_delta', index: 0,
  delta: { type: 'input_json_delta', partial_json: '{"command":"generate-pdfs"}' },
}
const streamError = {
  type: 'error', error: { type: 'api_error', message: 'Fixture stream disconnected' },
}

function sse(events: { type: string; [key: string]: unknown }[]): Response {
  return new Response(events.map(event => (
    `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`
  )).join(''), { headers: { 'content-type': 'text/event-stream' } })
}

function captureHelperRequests(text: string, ...responses: Response[]) {
  const requests: Record<string, unknown>[] = []
  fetchSpy = spyOn(globalThis, 'fetch').mockImplementation(Object.assign(async (_input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
    requests.push(JSON.parse(String(init?.body)))
    const response = responses.shift()
    if (response) return response
    return sse([
      messageStart,
      { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
      { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text } },
      { type: 'content_block_stop', index: 0 },
      { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 5 } },
      { type: 'message_stop' },
    ])
  }, { preconnect: () => {} }))
  return requests
}

test('image size recovery omits only the rejected user turn and preserves later attachments', async () => {
  const requests = captureHelperRequests('done', Response.json({
    type: 'error', error: { type: 'invalid_request_error', message: 'image exceeds 5 MB maximum' },
  }, { status: 400 }))
  const imageTurn = (data: string) => createUserMessage({ content: [
    { type: 'text', text: 'inspect' },
    { type: 'image', source: { type: 'base64', media_type: 'image/png', data } },
  ] })
  const rejected = imageTurn('YmFk')
  const history = [imageTurn('b2xk'), createAssistantMessage({ content: 'ok' }), rejected]
  let effortScope = {}
  let recovered: ReturnType<typeof createAssistantMessage> | undefined
  const run = async () => {
    for await (const reply of queryModelWithStreaming({
      messages: history, systemPrompt: asSystemPrompt([]), thinkingConfig: { type: 'disabled' }, tools: [],
      signal: new AbortController().signal,
      options: {
        model: 'fixture-model', isNonInteractiveSession: true, querySource: 'sdk',
        agents: [], mcpTools: [], hasAppendSystemPrompt: false, effortScope,
        getToolPermissionContext: async () => getEmptyToolPermissionContext(),
      },
    })) {
      if (reply.type === 'assistant') recovered = reply
    }
  }
  await run()
  expect(recovered?.rejectedImageTurn).toBe(rejected.uuid)
  history.push(structuredClone(recovered!), imageTurn('bmV3'))
  await run()
  effortScope = {}
  history.push(createAssistantMessage({ content: 'ok' }), createUserMessage({ content: 'resume' }))
  await run()
  expect(requests.map(request => JSON.stringify(request.messages).match(/b2xk|YmFk|bmV3/g)))
    .toEqual([['b2xk', 'YmFk'], ['b2xk'], ['b2xk', 'bmV3'], ['b2xk', 'bmV3']])
  expect(JSON.stringify(rejected.message)).toContain('YmFk')
})

test.each([
  ['image', 0, false],
  ['image', 1, true],
  ['document', 1, false],
] as const)('recovers the indexed %s at %i and remembers it after resume', async (kind, index, rejectBoth) => {
  const reject = (i: number) => Response.json({
    type: 'error', error: { type: 'invalid_request_error', message: `messages.2.content.${i}.${kind}: could not be processed` },
  }, { status: 400 })
  const requests = captureHelperRequests('done', reject(index), ...rejectBoth ? [reject(0)] : [])
  const attachments = ['YWFh', 'YmJi'].map((data, i) => createUserMessage({
    content: kind === 'image' ? [{
      type: 'tool_result', tool_use_id: 'read-' + i, content: [
        { type: 'image', source: { type: 'base64', media_type: 'image/png', data } },
      ],
    }] : [{ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data } }],
    isMeta: kind === 'document',
  }))
  const history = [
    createUserMessage({ content: 'inspect both' }),
    createAssistantMessage({ content: kind === 'image' ? [0, 1].map(i => ({
      type: 'tool_use' as const, id: 'read-' + i, name: 'Read', input: { file_path: '/tmp/' + i },
    })) : 'ready' }),
    ...attachments,
  ]
  for (let call = 0; call < 2; call++) {
    for await (const reply of queryModelWithStreaming({
      messages: [...history], systemPrompt: asSystemPrompt([]), thinkingConfig: { type: 'disabled' }, tools: [],
      signal: new AbortController().signal,
      options: {
        model: 'fixture-model', isNonInteractiveSession: true, querySource: 'sdk',
        agents: [], mcpTools: [], hasAppendSystemPrompt: false, effortScope: {},
        getToolPermissionContext: async () => getEmptyToolPermissionContext(),
      },
    })) {
      if (reply.type === 'assistant') {
        expect(reply.isApiErrorMessage).not.toBe(true)
        history.push(structuredClone(reply))
      }
    }
    history.push(createUserMessage({ content: 'continue' }))
  }
  expect(requests).toHaveLength(rejectBoth ? 4 : 3)
  expect(JSON.stringify(requests[1]?.messages)).not.toContain(index ? 'YmJi' : 'YWFh')
  expect(JSON.stringify(requests[1]?.messages)).toContain(index ? 'YWFh' : 'YmJi')
  for (const request of requests.slice(-2)) {
    const sent = JSON.stringify(request.messages)
    expect(sent).toContain('Do not retry reading')
    expect(sent).not.toContain(index ? 'YmJi' : 'YWFh')
    expect(sent.includes(index ? 'YWFh' : 'YmJi')).toBe(!rejectBoth)
    if (kind === 'image') expect(sent.match(/"tool_use_id":"read-/g)).toHaveLength(2)
  }
  expect(JSON.stringify(attachments)).toContain('YmJi')
  expect(JSON.stringify(attachments)).toContain('YWFh')
})

test('fast model title generation lets the endpoint choose reasoning and retains JSON output', async () => {
  const { generateSessionTitle } = await import('../../../utils/sessionTitle.js')
  const requests = captureHelperRequests('{"title":"Review documents"}')
  expect(await generateSessionTitle('Review two documents', new AbortController().signal)).toBe('Review documents')
  expect(requests).toHaveLength(1)
  expect(requests[0]).not.toHaveProperty('thinking')
  expect(requests[0]).toHaveProperty('output_config.format.type', 'json_schema')
})

test('disabled experimental betas omit helper formats and retain usable JSON replies', async () => {
  process.env.CLAUDE_CODE_DISABLE_EXPERIMENTAL_BETAS = '1'
  const { generateSessionTitle } = await import('../../../utils/sessionTitle.js')
  const { execPromptHook } = await import('../../../utils/hooks/execPromptHook.js')
  const requests = captureHelperRequests('{"title":"Review documents","ok":false,"reason":"missing"}')
  expect(await generateSessionTitle('Review', new AbortController().signal)).toBe('Review documents')
  const result = await execPromptHook(
    { type: 'prompt', prompt: 'Check review', model: 'fixture-model' },
    'Review', 'PreToolUse', '{}', new AbortController().signal, {
      options: { tools: [] },
      getAppState: () => ({ toolPermissionContext: getEmptyToolPermissionContext() }),
      setResponseLength: () => {},
    } as unknown as Parameters<typeof execPromptHook>[5],
  )
  expect(result.preventContinuation).toBe(true)
  expect(requests).toHaveLength(2)
  for (const request of requests) {
    expect(request).not.toHaveProperty('output_config.format')
    expect(JSON.stringify(request.betas ?? [])).not.toContain('structured-outputs')
  }
})

test('helper format rejection retries once and does not follow the session to a new gateway', async () => {
  process.env.CLAUDE_CODE_DISABLE_EXPERIMENTAL_BETAS = '0'
  process.env.MOSS_MODEL_BASE_URL = 'https://helper-format.invalid'
  const { generateSessionTitle } = await import('../../../utils/sessionTitle.js')
  const requests = captureHelperRequests('{"title":"Review documents"}', Response.json({
    type: 'error',
    error: { type: 'invalid_request_error', message: 'output_config.format: Extra inputs are not permitted' },
  }, { status: 400 }))
  const title = (description: string) => generateSessionTitle(description, new AbortController().signal)
  expect(await title('Review the first document')).toBe('Review documents')
  expect(await title('Review the second document')).toBe('Review documents')
  process.env.MOSS_MODEL_BASE_URL = 'https://another.invalid'
  expect(await title('Review the third document')).toBe('Review documents')
  expect(requests).toHaveLength(4)
  expect(requests[0]).toHaveProperty('output_config.format')
  expect(requests[1]).not.toHaveProperty('output_config.format')
  expect(requests[2]).not.toHaveProperty('output_config.format')
  expect(requests[3]).toHaveProperty('output_config.format')
})

test('tool summaries never expose API errors as successful labels', async () => {
  const { generateToolUseSummary } = await import('../../toolUseSummary/toolUseSummaryGenerator.js')
  let calls = 0
  fetchSpy = spyOn(globalThis, 'fetch').mockImplementation(Object.assign(async () => {
    calls++
    return Response.json({ type: 'error', error: { type: 'invalid_request_error', message: 'Bad request' } }, { status: 400 })
  }, { preconnect: () => {} }))
  const result = await generateToolUseSummary({
    tools: [{ name: 'Read', input: {}, output: 'example' }],
    signal: new AbortController().signal,
    isNonInteractiveSession: true,
  })
  expect(calls).toBe(1)
  expect(result).toBeNull()
})

test('away summary leaves reasoning to the configured endpoint', async () => {
  const { generateAwaySummary } = await import('../../awaySummary.js')
  const requests = captureHelperRequests('Ready for review.')
  const summary = await generateAwaySummary([createUserMessage({ content: 'Review a document' })], new AbortController().signal)
  expect(summary).toBe('Ready for review.')
  expect(requests).toHaveLength(1)
  expect(requests[0]).not.toHaveProperty('thinking')
})

test('prompt hooks preserve reasoning and still honor negative decisions', async () => {
  const { execPromptHook } = await import('../../../utils/hooks/execPromptHook.js')
  const requests = captureHelperRequests('{"ok":false,"reason":"Missing review"}')
  const context = {
    options: { tools: [], thinkingConfig: { type: 'adaptive' } },
    getAppState: () => ({ toolPermissionContext: getEmptyToolPermissionContext(), effortValue: 'low' }),
    setResponseLength: () => {},
  } as unknown as Parameters<typeof execPromptHook>[5]
  const result = await execPromptHook(
    { type: 'prompt', prompt: 'Check review', model: 'gpt-6.1-sol' },
    'Review', 'Stop', '{}', new AbortController().signal, context,
  )
  expect(result.outcome).toBe('blocking')
  expect(requests[0]?.thinking).toEqual({ type: 'adaptive' })
  expect(requests[0]).toHaveProperty('output_config.effort', 'low')
  expect(result.preventContinuation).toBeFalsy()
})

test('only a matching earlier stop feedback shortens a long condition', async () => {
  const { execPromptHook } = await import('../../../utils/hooks/execPromptHook.js')
  captureHelperRequests('{"ok":false,"reason":"incomplete"}')
  const evaluate = async (prompt: string, messages: ReturnType<typeof createUserMessage>[]) =>
    (await execPromptHook(
      { type: 'prompt', prompt, model: 'fixture-model' },
      'Review', 'Stop', '{"marker":"private event"}', new AbortController().signal, {
        options: { tools: [] },
        getAppState: () => ({ toolPermissionContext: getEmptyToolPermissionContext() }),
        setResponseLength: () => {},
      } as unknown as Parameters<typeof execPromptHook>[5], messages,
    )).blockingError?.blockingError
  const prompt = 'a'.repeat(499) + '\u{1F600}' + 'b'.repeat(50)
  const first = await evaluate(prompt, [])
  expect(first).toBe(`[${prompt}]: incomplete`)
  const content = `Stop hook feedback:\n${first}`
  const history = [createUserMessage({ content, isMeta: true })]
  const repeat = await evaluate(prompt, history)
  expect(repeat).not.toContain('bbbb')
  expect(repeat).toContain('incomplete')
  expect(repeat).not.toMatch(/[\uD800-\uDFFF]/u)
  expect(await evaluate(prompt, [createUserMessage({ content })])).toBe(first)
  expect(await evaluate(prompt + 'X', history)).toContain(prompt + 'X')
  expect(await evaluate(prompt, [])).toBe(first)
})

test.each(['Stop', 'SubagentStop'] as const)('reports %s evaluation API errors before parsing JSON', async event => {
  const { execPromptHook } = await import('../../../utils/hooks/execPromptHook.js')
  const requests = captureHelperRequests('', Response.json({
    type: 'error', error: { type: 'permission_error', message: 'Evaluation denied' },
  }, { status: 403 }))
  const result = await execPromptHook(
    { type: 'prompt', prompt: 'Check review', model: 'fixture-model' },
    'Review', event, '{}', new AbortController().signal, {
      options: { tools: [] },
      getAppState: () => ({ toolPermissionContext: getEmptyToolPermissionContext() }),
      setResponseLength: () => {},
    } as unknown as Parameters<typeof execPromptHook>[5],
  )
  expect(requests).toHaveLength(1)
  expect(result.outcome).toBe('non_blocking_error')
  expect(result.message?.attachment.stderr).toContain('Evaluation denied')
  expect(result.message?.attachment.stderr).not.toContain('JSON validation failed')
})

test.each(['Stop', 'SubagentStop', 'PreToolUse'] as const)(
  'a negative %s decision distinguishes retry from denial',
  async event => {
    const { execPromptHook } = await import('../../../utils/hooks/execPromptHook.js')
    const requests = captureHelperRequests('{"ok":false,"reason":"review required"}')
    const result = await execPromptHook(
      { type: 'prompt', prompt: 'Check review', model: 'fixture-model' },
      'Review', event, '{}', new AbortController().signal, {
        options: { tools: [] },
        getAppState: () => ({ toolPermissionContext: getEmptyToolPermissionContext() }),
        setResponseLength: () => {},
      } as unknown as Parameters<typeof execPromptHook>[5],
    )
    expect(result.outcome).toBe('blocking')
    expect(result.blockingError?.blockingError).toContain('review required')
    expect(Boolean(result.preventContinuation)).toBe(event === 'PreToolUse')
    const prompt = JSON.stringify(requests[0]?.system)
    expect(prompt).toContain('evidence')
    if (event === 'PreToolUse') {
      expect(prompt).toContain('ok=false')
      expect(prompt).toContain('block')
    } else {
      expect(prompt).toContain('stop')
      expect(prompt).toContain('impossible')
    }
  },
)

test.each(['Stop', 'PreToolUse'] as const)('impossible cannot authorize %s', async event => {
  const { execPromptHook } = await import('../../../utils/hooks/execPromptHook.js')
  captureHelperRequests('{"ok":false,"reason":"missing device","impossible":true}')
  const result = await execPromptHook(
    { type: 'prompt', prompt: 'Check device', model: 'fixture-model' },
    'Review', event, '{}', new AbortController().signal, {
      options: { tools: [] },
      getAppState: () => ({ toolPermissionContext: getEmptyToolPermissionContext() }),
      setResponseLength: () => {},
    } as unknown as Parameters<typeof execPromptHook>[5],
  )
  expect(Boolean(result.preventContinuation)).toBe(event === 'PreToolUse')
  expect(Boolean(result.blockingError)).toBe(event === 'PreToolUse')
})

test('agent generator omits forced thinking and accepts a complete definition', async () => {
  const { generateAgent } = await import('../../../components/agents/generateAgent.js')
  const definition = { identifier: 'reviewer', whenToUse: 'Before sharing', systemPrompt: 'Review the draft.' }
  const requests = captureHelperRequests(JSON.stringify(definition))
  expect(await generateAgent('Review drafts', 'fixture-model', [], new AbortController().signal)).toEqual(definition)
  expect(requests).toHaveLength(1)
  expect(requests[0]).not.toHaveProperty('thinking')
})

test('native search leaves room for reasoning and requires actual search results', async () => {
  const { probeNativeWebSearch } = await import('../../../tools/WebSearchTool/nativeProbe.js')
  const requests = captureHelperRequests('I searched the web.')
  const result = await probeNativeWebSearch('gpt-6.2-sol')
  expect(result.status).toBe('unknown')
  expect(result.reasonCode).toBe('no-server-tool-evidence')
  expect(requests).toHaveLength(1)
  expect(requests[0]).not.toHaveProperty('thinking')
  expect(requests[0]?.max_tokens).toBe(4096)
  expect(requests[0]).toHaveProperty('output_config.effort', 'low')
})

test('a slow first model check can succeed after the overload retry window', async () => {
  const model = 'validation-slow-first'
  const read = spyOn(settings, 'getSettings_DEPRECATED').mockReturnValue({ availableModels: [model] })
  fetchSpy = spyOn(globalThis, 'fetch').mockImplementation(Object.assign(async (_input: RequestInfo | URL, init?: RequestInit) => {
    await new Promise(resolve => setTimeout(resolve, 2800))
    init?.signal?.throwIfAborted()
    return Response.json(responseMessage)
  }, { preconnect: () => {} }))
  try {
    expect(await validateModel(model)).toEqual({ valid: true })
  } finally {
    read.mockRestore()
  }
})

test('model validation reports the gateway message without the response envelope', async () => {
  const model = 'validation-forbidden'
  const read = spyOn(settings, 'getSettings_DEPRECATED').mockReturnValue({ availableModels: [model] })
  fetchSpy = spyOn(globalThis, 'fetch').mockImplementation(Object.assign(async () =>
    Response.json({
      type: 'error', request_id: 'req_private',
      error: { type: 'permission_error', message: 'Not available here' },
    }, { status: 403 }), { preconnect: () => {} }))
  try {
    expect(await validateModel(model)).toEqual({
      valid: false, error: 'API error: 403 Not available here', reason: 'api_error',
    })
    expect(fetchSpy).toHaveBeenCalledTimes(1)
  } finally {
    read.mockRestore()
  }
})

for (const scenario of ['once', 'busy', 'missing']) {
  test(`model validation retries overload within a bounded window: ${scenario}`, async () => {
    let calls = 0
    fetchSpy = spyOn(globalThis, 'fetch').mockImplementation(Object.assign(async () => {
      calls++
      if (scenario === 'once' && calls > 1) return Response.json(responseMessage)
      const missing = scenario === 'missing'
      return Response.json({ type: 'error', error: {
        type: missing ? 'not_found_error' : 'overloaded_error', message: missing ? 'Not found' : 'Overloaded',
      } }, { status: missing ? 404 : 529 })
    }, { preconnect: () => {} }))
    const model = 'validation-' + scenario
    const read = spyOn(settings, 'getSettings_DEPRECATED').mockReturnValue({ availableModels: [model] })
    try {
      const result = await validateModel(model)
      expect(result.valid).toBe(scenario === 'once')
      if (result.valid) expect(await validateModel(model)).toEqual({ valid: true })
      expect(calls).toBe(scenario === 'missing' ? 1 : scenario === 'once' ? 2 : 3)
    } finally {
      read.mockRestore()
    }
  })
}

test('a parameter error is not evidence of unsupported native search', async () => {
  const { probeNativeWebSearch } = await import('../../../tools/WebSearchTool/nativeProbe.js')
  fetchSpy = spyOn(globalThis, 'fetch').mockImplementation(Object.assign(async () =>
    Response.json({ type: 'error', error: { type: 'invalid_request_error', message: 'Bad reasoning effort' } }, { status: 400 }),
    { preconnect: () => {} }))
  expect((await probeNativeWebSearch('fixture-model')).status).toBe('unknown')
})

async function runQuery(
  settings: Partial<AdvancedSettings>,
  firstResponse = sse([]),
  fallbackResponse: Response | ((signal: AbortSignal) => Response) = new Response(JSON.stringify(responseMessage), {
    headers: { 'content-type': 'application/json' },
  }),
  retryBudget?: RetryBudget,
  tools: Parameters<typeof queryModelWithStreaming>[0]['tools'] = [],
  effortScope?: object,
  prompt = 'Generate the two PDFs.',
  signal = new AbortController().signal,
  agentId?: Parameters<typeof queryModelWithStreaming>[0]['options']['agentId'],
  streamRecoveryExhausted = false,
  thinkingConfig: Parameters<typeof queryModelWithStreaming>[0]['thinkingConfig'] = { type: 'disabled' },
) {
  process.env.MOSS_RUNTIME_ADVANCED_SETTINGS = JSON.stringify(settings)
  const requests: { stream?: boolean; tools?: { name: string; input_schema?: unknown }[] }[] = []
  fetchSpy = spyOn(globalThis, 'fetch').mockImplementation(async (_input, init) => {
    requests.push(JSON.parse(String(init?.body)))
    if (requests.length === 1) return firstResponse
    if (requests.length === 2) return typeof fallbackResponse === 'function'
      ? fallbackResponse(init!.signal!) : fallbackResponse
    throw new Error('Unexpected extra recovery request')
  })
  let fallbacks = 0
  const incomplete: string[] = []
  const output = []
  for await (const message of queryModelWithStreaming({
    messages: [
      createUserMessage({ content: prompt }),
      createAssistantMessage({ content: [{
        type: 'tool_use', id: 'previous-tool', name: 'Bash', input: { command: 'generate-pdfs' },
      }] }),
      createUserMessage({ content: [{
        type: 'tool_result', tool_use_id: 'previous-tool', content: 'PDFs generated.',
      }] }),
    ],
    systemPrompt: [], thinkingConfig, tools,
    signal,
    options: {
      model: 'fixture-model', isNonInteractiveSession: true,
      querySource: 'sdk', agents: [], mcpTools: [], hasAppendSystemPrompt: false,
      getToolPermissionContext: async () => getEmptyToolPermissionContext(),
      onStreamingFallback: () => { fallbacks++ },
      onIncompleteStream: reason => { incomplete.push(reason) },
      retryBudget, effortScope, agentId, streamRecoveryExhausted,
    },
  })) output.push(message)
  if (requests.length === 0) {
    throw new Error(`Fixture request was never sent: ${JSON.stringify(output)}`)
  }
  return {
    requests, fallbacks, incomplete,
    events: output.filter(message => message.type === 'stream_event').map(message => message.event),
    assistants: output.filter(message => message.type === 'assistant'),
  }
}

describe('independent stream recovery policy', () => {
  test.each([4096, 0, 1, 999999])('honors a smaller reported output limit once: %i', async limit => {
    process.env.CLAUDE_CODE_MAX_RETRIES = '0'
    const reject = () => Response.json({ type: 'error', error: {
      type: 'invalid_request_error',
      message: `max_tokens: 32000 > ${limit}, which is the maximum allowed number of output tokens for this model`,
    } }, { status: 400 })
    const result = await runQuery({}, reject(), reject())
    expect(result.requests.map(r => r.max_tokens)).toEqual(limit === 4096 ? [32000, 4096] : [32000])
  })

  test('the fallback timeout includes reading the response body', async () => {
    process.env.API_TIMEOUT_MS = '120'
    process.env.CLAUDE_CODE_MAX_RETRIES = '0'
    let cancelled = false
    const result = await runQuery({}, sse([]), signal => new Response(new ReadableStream({
      start(controller) {
        const json = new TextEncoder().encode(JSON.stringify(responseMessage))
        controller.enqueue(json.slice(0, 8))
        const timer = setTimeout(() => {
          controller.enqueue(json.slice(8))
          controller.close()
        }, 600)
        signal.addEventListener('abort', () => {
          clearTimeout(timer)
          cancelled = true
          controller.error(new DOMException('Aborted', 'AbortError'))
        }, { once: true })
      },
    }), { headers: { 'content-type': 'application/json' } }))
    expect(cancelled).toBe(true)
    expect(result.assistants.at(-1)).toMatchObject({ isApiErrorMessage: true })
  })

  test('a failed non-streaming fallback uses only the retries left after streaming', async () => {
    process.env.CLAUDE_CODE_MAX_RETRIES = '1'
    const error = Response.json({ type: 'error', error: { type: 'api_error', message: 'outage' } },
      { status: 500 })
    const result = await runQuery({}, sse([]), error)
    expect(result.fallbacks).toBe(1)
    expect(result.requests.map(request => !!request.stream)).toEqual([true, false])
  })

  test('zero retries still allows the first non-streaming fallback', async () => {
    process.env.CLAUDE_CODE_MAX_RETRIES = '0'
    const result = await runQuery({}, sse([]))
    expect(result.requests.map(request => !!request.stream)).toEqual([true, false])
    expect(result.assistants[0]?.message.content).toEqual(responseMessage.content)
  })

  for (const reason of ['This model does not support the effort parameter',
    'output_config.effort: Extra inputs are not permitted', 'Unsupported output_config.format']) {
    test(`retry once without effort only for explicit rejections: ${reason}`, async () => {
      process.env.CLAUDE_CODE_EXTRA_BODY = JSON.stringify({ output_config: { effort: 'high', sibling: 1 } })
      const reject = () => Response.json({ type: 'error', error: {
        type: 'invalid_request_error', message: reason,
      } }, { status: 400 })
      const result = await runQuery({}, reject(), reject())
      const expected = [{ output_config: { effort: 'high', sibling: 1 } }]
      expect(result.requests).toMatchObject(reason.includes('effort')
        ? [...expected, { output_config: { sibling: 1 } }] : expected)
      expect(result.requests).toHaveLength(reason.includes('effort') ? 2 : 1)
      if (result.requests[1]) expect(result.requests[1]).not.toHaveProperty('output_config.effort')
    })
  }

  test('retries once without the beta header rejected by a gateway', async () => {
    process.env.ANTHROPIC_BETAS = 'claude-code-20250219'
    clearBetasCaches()
    const reject = () => Response.json({ type: 'error', error: {
      type: 'invalid_request_error', message: 'Unsupported beta header: claude-code-20250219',
    } }, { status: 400 })
    const retry = sse([
      messageStart,
      { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
      { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'recovered' } },
      { type: 'content_block_stop', index: 0 },
      { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 5 } },
      { type: 'message_stop' },
    ])
    const result = await runQuery({}, reject(), retry)
    expect(result.requests).toHaveLength(2)
    expect(new Headers(fetchSpy?.mock.calls[0]?.[1]?.headers).get('anthropic-beta')).toContain('claude-code-20250219')
    expect(new Headers(fetchSpy?.mock.calls[1]?.[1]?.headers).get('anthropic-beta')).not.toContain('claude-code-20250219')
    expect(result.assistants.at(-1)?.message.content).toEqual([{ type: 'text', text: 'recovered' }])
  })

  test.each([400, 403, 422])('drops rejected native context management once on %i', async status => {
    process.env.CLAUDE_CODE_DISABLE_EXPERIMENTAL_BETAS = '0'
    process.env.CLAUDE_CODE_EXTRA_BODY = JSON.stringify({ sibling: 'keep' })
    clearBetasCaches()
    const reject = () => Response.json({ type: 'error', error: {
      type: 'invalid_request_error', message: 'context_management: Extra inputs are not permitted',
    } }, { status })
    const { requests, assistants } = await runQuery({}, reject(), reject(), undefined, [],
      undefined, 'Context management', undefined, undefined, false, { type: 'adaptive' })
    expect(requests[0]).toHaveProperty('context_management')
    expect(requests).toHaveLength(2)
    expect(requests[1]).not.toHaveProperty('context_management')
    expect(requests[1]).toHaveProperty('sibling', 'keep')
    expect(assistants.at(-1)?.isApiErrorMessage).toBe(true)
    const betas = (i: number) => new Headers(fetchSpy?.mock.calls[i]?.[1]?.headers).get('anthropic-beta')?.split(',')
    expect(betas(0)).toContain('context-management-2025-06-27')
    expect(betas(1)).toEqual(betas(0)?.filter(header => header !== 'context-management-2025-06-27'))
  })

  test.each([400, 422])('retries without beta headers rejected by status %i', async status => {
    process.env.ANTHROPIC_BETAS = 'claude-code-20250219,interleaved-thinking-2025-05-14'
    clearBetasCaches()
    const reject = () => Response.json({ type: 'error', error: {
      type: 'invalid_request_error',
      message: 'Unsupported beta: claude-code-20250219, interleaved-thinking-2025-05-14',
    } }, { status })
    const retry = sse([
      messageStart,
      { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
      { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'recovered' } },
      { type: 'content_block_stop', index: 0 },
      { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 5 } },
      { type: 'message_stop' },
    ])
    const result = await runQuery({}, reject(), retry)
    expect(result.requests).toHaveLength(2)
    const firstBetas = new Headers(fetchSpy?.mock.calls[0]?.[1]?.headers).get('anthropic-beta') ?? ''
    const secondBetas = new Headers(fetchSpy?.mock.calls[1]?.[1]?.headers).get('anthropic-beta') ?? ''
    expect(firstBetas).toContain('claude-code-20250219')
    expect(firstBetas).toContain('interleaved-thinking-2025-05-14')
    expect(secondBetas).not.toContain('claude-code-20250219')
    expect(secondBetas).not.toContain('interleaved-thinking-2025-05-14')
  })

  test.each([
    [400, 'unsupported-unknown-20991231'],
    [403, 'claude-code-20250219'],
  ] as const)('does not retry an unknown or forbidden beta rejection: %i %s', async (status, header) => {
    process.env.ANTHROPIC_BETAS = 'claude-code-20250219'
    clearBetasCaches()
    const reject = () => Response.json({ type: 'error', error: {
      type: 'invalid_request_error', message: `Unsupported beta: ${header}`,
    } }, { status })
    const result = await runQuery({}, reject())
    expect(result.requests).toHaveLength(1)
  })

  test('cap high search effort only when the search request has no thinking', async () => {
    const requests = captureHelperRequests('ok')
    for (const [querySource, type, effort] of [
      ['web_search_tool', 'disabled', 'max'],
      ['web_search_tool', 'disabled', 'xhigh'],
      ['web_search_tool', 'disabled', 'medium'],
      ['web_search_tool', 'auto', 'max'],
      ['sdk', 'disabled', 'max'],
    ] as const) {
      process.env.CLAUDE_CODE_EXTRA_BODY = JSON.stringify({
        output_config: { effort, sibling: 1 },
        thinking: { type: type === 'auto' ? 'adaptive' : 'disabled' },
      })
      for await (const _ of queryModelWithStreaming({
        messages: [createUserMessage({ content: [querySource, type, effort].join(' ') })],
        systemPrompt: asSystemPrompt([]), thinkingConfig: { type }, tools: [],
        signal: new AbortController().signal,
        options: { model: 'claude-opus-4-6', isNonInteractiveSession: true, querySource,
          agents: [], mcpTools: [], hasAppendSystemPrompt: false,
          getToolPermissionContext: async () => getEmptyToolPermissionContext() },
      })) { /* consume response */ }
    }
    expect(requests.map(request => request.output_config)).toEqual(
      ['high', 'high', 'medium', 'max', 'max'].map(effort => ({ effort, sibling: 1 })),
    )
  })

  for (const source of ['forced', 'extra']) {
    test(`omit ${source} effort only on known incompatible models`, async () => {
      process.env.CLAUDE_CODE_EFFORT_LEVEL = 'high'
      if (source === 'forced') process.env.CLAUDE_CODE_ALWAYS_ENABLE_EFFORT = '1'
      process.env.CLAUDE_CODE_EXTRA_BODY = JSON.stringify({
        output_config: { ...(source === 'extra' && { effort: 'high' }), sibling: 'keep' },
        other: true,
      })
      const requests = captureHelperRequests('ok')
      for (const model of ['claude-haiku-4-5-20251001', 'vendor/claude-sonnet-4-5',
        'claude-sonnet-4-6', 'custom-haiku-route']) {
        for await (const _ of queryModelWithStreaming({
          messages: [createUserMessage({ content: 'query ' + model })],
          systemPrompt: asSystemPrompt([]), thinkingConfig: { type: 'disabled' }, tools: [],
          signal: new AbortController().signal,
          options: { model, isNonInteractiveSession: true, querySource: 'sdk',
            agents: [], mcpTools: [], hasAppendSystemPrompt: false,
            getToolPermissionContext: async () => getEmptyToolPermissionContext() },
        })) { /* consume response */ }
      }
      expect(requests.map(request => request.output_config)).toEqual([
        { sibling: 'keep' }, { sibling: 'keep' },
        { sibling: 'keep', effort: 'high' }, { sibling: 'keep', effort: 'high' },
      ])
      expect(requests.every(request => request.other === true)).toBe(true)
    })
  }

  test('prompt overflow retries only once with a smaller MCP schema and keeps the original', async () => {
    process.env.ENABLE_TOOL_SEARCH = 'false'
    const reject = () => Response.json({
      type: 'error', error: { type: 'invalid_request_error', message: 'prompt is too long: 201000 tokens > 200000 maximum' },
    }, { status: 400 })
    const inputJSONSchema = {
      type: 'object' as const, required: ['query'],
      properties: { query: { type: 'string', description: '文'.repeat(180000) } },
    }
    const tool = { ...FileReadTool, name: 'mcp__fixture__large', isMcp: true, inputJSONSchema }
    const result = await runQuery({}, reject(), reject(), undefined, [FileReadTool, tool])
    expect(result.requests).toHaveLength(2)
    expect(result.requests[1]?.tools?.[0]).toEqual(result.requests[0]?.tools?.[0])
    expect(result.requests[1]?.tools?.[1]?.input_schema).toEqual({
      type: 'object', properties: { query: { type: 'string' } },
    })
    expect(inputJSONSchema.properties.query.description).toHaveLength(180000)
    expect(inputJSONSchema.required).toEqual(['query'])
  })
  test('a rejected MCP schema is omitted once and only in its own session', async () => {
    process.env.ENABLE_TOOL_SEARCH = 'false'
    const reject = () => Response.json({
      type: 'error', error: { type: 'invalid_request_error', message: 'tools.1.input_schema: invalid schema' },
    }, { status: 400 })
    const tools = [FileReadTool, { ...FileReadTool, name: 'mcp__fixture__probe', isMcp: true }]
    const scope = {}
    const first = await runQuery({}, reject(), reject(), undefined, tools, scope)
    expect(first.requests).toHaveLength(2)
    expect(first.requests[1]?.tools?.[0]).toEqual(first.requests[0]?.tools?.[0])
    expect(first.requests[1]?.tools?.[1]).toMatchObject({ input_schema: { type: 'object' } })
    expect(first.requests[1]?.tools?.[1]).not.toHaveProperty('input_schema.properties')
    fetchSpy?.mockRestore()
    const same = await runQuery({}, reject(), reject(), undefined, tools, scope, 'Second request')
    expect(same.requests).toHaveLength(1)
    expect(same.requests[0]?.tools?.[1]).not.toHaveProperty('input_schema.properties')
    fetchSpy?.mockRestore()
    const other = await runQuery({}, reject(), reject(), undefined, tools, {}, 'New session')
    expect(other.requests[0]?.tools?.[1]).toHaveProperty('input_schema.properties')
  })

  test('a successful ToolSearch fallback is remembered by this conversation only', async () => {
    process.env.ENABLE_TOOL_SEARCH = 'true'
    const reject = () => Response.json({
      type: 'error', error: { type: 'invalid_request_error', message: 'tool_reference blocks are not supported' },
    }, { status: 400 })
    const tools = [ToolSearchTool, { ...FileReadTool, name: 'mcp__fixture__probe', isMcp: true }]
    const requests = captureHelperRequests('done', reject())
    const prompt = createUserMessage({ content: 'Use an available tool.' })
    const run = async (messages: Parameters<typeof queryModelWithStreaming>[0]['messages']) => {
      const replies = []
      for await (const reply of queryModelWithStreaming({
        messages, systemPrompt: asSystemPrompt([]), thinkingConfig: { type: 'disabled' },
        tools, signal: new AbortController().signal,
        options: {
          model: 'fixture-model', isNonInteractiveSession: true, querySource: 'sdk',
          agents: [], mcpTools: [], hasAppendSystemPrompt: false, effortScope: {},
          getToolPermissionContext: async () => getEmptyToolPermissionContext(),
        },
      })) if (reply.type === 'assistant') replies.push(reply)
      return replies
    }
    const replies = await run([prompt])
    await run([prompt, ...structuredClone(replies), createUserMessage({ content: 'resume' })])
    await run([createUserMessage({ content: 'Separate conversation' })])
    expect(requests.map(r => JSON.stringify(r.tools).includes('"name":"ToolSearch"')))
      .toEqual([true, false, false, true])
    expect(requests.map(r => JSON.stringify(r.tools).includes('"name":"mcp__fixture__probe"')))
      .toEqual([false, true, true, false])
    fetchSpy?.mockRestore()
    const failed = await runQuery({}, reject(), reject(), undefined, tools)
    expect(failed.assistants[0]?.isApiErrorMessage).toBe(true)
    expect(failed.assistants[0]).not.toHaveProperty('rejectedToolSearch')
  })

  test.each([
    [400, 'ToolSearch is not supported', 2],
    [422, 'invalid request', 2],
    [400, 'prompt is too long', 1],
    [400, 'This model’s maximum context length is 8192 tokens.', 1],
    [400, 'context_length_exceeded', 1],
    [403, 'forbidden', 1],
  ] as const)('bounds tool search recovery for %d %s', async (status, message, count) => {
    process.env.ENABLE_TOOL_SEARCH = 'true'
    const rejection = () => Response.json({
      type: 'error', error: { type: 'invalid_request_error', message },
    }, { status })
    const result = await runQuery({}, rejection(), rejection(), undefined, [
      ToolSearchTool, { ...FileReadTool, name: 'mcp__fixture__probe', isMcp: true },
    ])
    expect(result.requests.map(req => req.tools?.map(tool => tool.name)))
      .toEqual([['ToolSearch'], ['mcp__fixture__probe']].slice(0, count))
    expect(result.assistants).toHaveLength(1)
    expect(result.assistants[0]?.isApiErrorMessage).toBe(true)
  })

  test.each([
    [400, 'input rejected', 'context_length_exceeded', true],
    [400, 'invalid temperature', 'invalid_request_error', false],
    [400, 'Context window exceeded', undefined, false],
    [400, 'Your request exceeded the maximum context length.', undefined, true],
    [403, 'maximum context length', undefined, false],
  ] as const)('recognizes context overflow on %d %s', async (status, message, code, overflow) => {
    process.env.ENABLE_TOOL_SEARCH = 'false'
    const rejection = Response.json({
      type: 'error', error: { type: 'invalid_request_error', message, code },
    }, { status })
    const result = await runQuery({}, rejection)
    expect(result.requests).toHaveLength(1)
    expect(result.assistants[0]?.message.content).toEqual([
      expect.objectContaining({
        type: 'text',
        text: overflow ? 'Prompt is too long' : expect.not.stringContaining('Prompt is too long'),
      }),
    ])
  })

  test.each(['max_tokens', 'model_context_window_exceeded'])(
    'non-streaming %s keeps the recovered reply before the continuation signal',
    async stop_reason => {
      const result = await runQuery({}, sse([]), Response.json({ ...responseMessage, stop_reason }))
      expect(result.fallbacks).toBe(1)
      expect(result.assistants).toHaveLength(2)
      expect(result.assistants[0]?.message.content).toEqual(responseMessage.content)
      expect(result.assistants[1]?.apiError).toBe('max_output_tokens')
    },
  )
  const stop = { type: 'content_block_stop', index: 0 }
  test('a missing tool id triggers recovery before emitting an unpairable tool call', async () => {
    const result = await runQuery({}, sse([
      messageStart,
      { ...toolStart, content_block: { type: 'tool_use', name: 'Read', input: {} } },
      toolInput, stop, { type: 'message_stop' },
    ]))
    expect(result.fallbacks).toBe(1)
    expect(result.assistants).toHaveLength(1)
    expect(result.assistants[0]?.message.content).toEqual(responseMessage.content)
  })
  const text = [
    messageStart,
    { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
    { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'partial' } },
    stop,
  ]

  const damagedText = { ...toolInput, delta: { type: 'text_delta' } }
  test.each([
    new Response('event: content_block_delta\ndata: {"bad":"frame"\n\n', {
      headers: { 'content-type': 'text/event-stream' },
    }),
    sse([{ type: 'message_start' }]),
    sse([messageStart, { type: 'content_block_start', index: 0 }]),
    sse([messageStart, text[1]!, { ...toolInput, delta: { text: 'bad' } }, stop]),
    sse([messageStart, text[1]!, { ...toolInput, delta: { type: 'thinking_delta', thinking: 'bad' } }]),
  ])('reports unreadable stream events without exposing parser errors when recovery is disabled #%#',
    async damaged => {
      const result = await runQuery({ moss_disable_nonstreaming_fallback: true }, damaged)
      expect(result.requests).toHaveLength(1)
      expect(result.assistants).toHaveLength(1)
      expect(result.assistants[0]?.message.content[0]).toMatchObject({
        type: 'text', text: 'API Error: Stream event unreadable',
      })
    },
  )

  const thinkingStart = {
    ...toolStart, content_block: { type: 'thinking', thinking: '', signature: '' },
  }
  test.each([
    [text[1]!, { type: 'text_delta' }],
    [text[1]!, { type: 'text_delta', text: 42 }],
    [toolStart, { type: 'input_json_delta', partial_json: null }],
    [thinkingStart, { type: 'thinking_delta' }],
    [thinkingStart, { type: 'signature_delta' }],
  ] as const)('rejects malformed %j %j before forwarding or saving it', async (start, delta) => {
    const result = await runQuery({}, sse([
      messageStart, start, { ...toolInput, delta }, stop, { type: 'message_stop' },
    ]))
    expect(result.events.some(event => event.type === 'content_block_delta')).toBe(false)
    expect(result.fallbacks).toBe(1)
    expect(result.assistants).toHaveLength(1)
    expect(result.assistants[0]?.message.content).toEqual(responseMessage.content)
  })
  test('continues completed text when the final message delta is missing', async () => {
    const result = await runQuery({}, sse([...text, { type: 'message_delta' }]))
    expect(result.incomplete).toEqual(['malformed'])
    expect(result.assistants).toHaveLength(1)
    expect(result.assistants[0]?.message.content[0]).toMatchObject({ text: 'partial' })
  })
  test('keeps completed text when the next delta is damaged', async () => {
    const result = await runQuery({}, sse([...text, text[1]!, damagedText, stop]))
    expect(result.incomplete).toEqual(['malformed'])
    expect(result.assistants).toHaveLength(1)
    expect(result.assistants[0]?.message.content[0]).toMatchObject({ text: 'partial' })
  })
  test('does not repeat a completed tool when the next text block is damaged', async () => {
    const result = await runQuery({}, sse([
      messageStart, toolStart, toolInput, stop, text[1]!, damagedText, stop,
    ]))
    expect(result.requests).toHaveLength(1)
    expect(result.assistants).toHaveLength(1)
    expect(result.assistants[0]?.message.content[0]).toMatchObject({ type: 'tool_use' })
  })
  test.each([stop, toolInput, toolStart])('never replays a closed tool after $type', async event => {
    const result = await runQuery({}, sse([
      messageStart, toolStart, toolInput, stop, event,
      { ...toolStart, index: 1 }, { ...toolInput, index: 1 }, { ...stop, index: 1 },
    ]))
    expect(result.assistants).toHaveLength(1)
    expect(result.requests).toHaveLength(1)
    expect(result.incomplete).toEqual([])
    expect(result.fallbacks).toBe(0)
  })

  test('a different tool id may reuse an index', async () => {
    const result = await runQuery({}, sse([
      messageStart, toolStart, toolInput, stop,
      { ...toolStart, content_block: { ...toolStart.content_block, id: 'another' } },
      toolInput, stop, { type: 'message_stop' },
    ]))
    expect(result.assistants).toHaveLength(2)
  })

  test('retain interrupted text for continuation', async () => {
    expect((await runQuery({}, sse(text))).incomplete).toEqual(['truncated'])
  })
  test.each([false, true])('an unclosed first text block respects recovery disabled=%s', async disabled => {
    const result = await runQuery({ moss_disable_nonstreaming_fallback: disabled }, sse(text.slice(0, 3)))
    expect(result.incomplete).toEqual([])
    expect(result.requests).toHaveLength(disabled ? 1 : 2)
    expect(result.assistants).toHaveLength(disabled ? 2 : 1)
    if (disabled) {
      expect(result.assistants[0]?.message.content[0]).toMatchObject({ text: 'partial' })
      expect(result.assistants[1]?.error).toBe('server_error')
      expect(result.assistants[1]?.message.content[0]).toMatchObject({
        type: 'text', text: expect.stringContaining('StreamTruncated'),
      })
    } else {
      expect(result.requests[1]?.stream).toBeFalsy()
      expect(result.assistants[0]?.message.content).toEqual(responseMessage.content)
    }
  })
  for (const type of ['timeout_error', 'api_error']) {
    test(`continue completed text after a mid-stream ${type} timeout`, async () => {
      const timeout = { type: 'error', error: { type, message: 'Request timed out' } }
      const result = await runQuery({}, sse([...text, timeout]))
      expect(result.incomplete).toEqual(['truncated'])
      expect(result.fallbacks).toBe(0)
      expect(result.assistants).toHaveLength(1)
      expect(result.assistants[0]?.message.content[0]).toMatchObject({ text: 'partial' })
      const tool = await runQuery({}, sse([messageStart, toolStart, toolInput, stop, timeout]),
        undefined, undefined, [], undefined, 'Timeout after a completed tool')
      expect(tool.incomplete).toEqual([])
      expect(tool.requests).toHaveLength(1)
    })
  }
  test('retry a thinking-only timeout without resuming the discarded thinking', async () => {
    const result = await runQuery({}, sse([
      messageStart,
      { type: 'content_block_start', index: 0, content_block: { type: 'thinking', thinking: '' } },
      { type: 'content_block_delta', index: 0, delta: { type: 'thinking_delta', thinking: 'thought' } },
      stop, { type: 'error', error: { type: 'timeout_error', message: 'Request timed out' } },
    ]), undefined, undefined, [], undefined, 'Timeout after thinking', undefined, undefined, false,
    { type: 'adaptive' })
    expect(result.incomplete).toEqual(['thinking_timeout'])
    expect(result.fallbacks).toBe(0)
  })
  test('SDK cancellation preserves open text but never finalizes partial tool calls', async () => {
    for (const events of [text.slice(0, -1), [messageStart, toolStart, toolInput]]) {
      const controller = new AbortController()
      const bytes = new Uint8Array(await sse(events).arrayBuffer())
      const body = new ReadableStream({
        start(stream) { stream.enqueue(bytes) },
        pull(stream) {
          controller.abort()
          stream.close()
        },
      })
      const response = new Response(body, { headers: { 'content-type': 'text/event-stream' } })
      const prompt = events[1] === toolStart ? 'Interrupt tool input' : 'Interrupt text'
      const result = await runQuery({}, response, undefined, undefined, [], undefined, prompt, controller.signal)
      expect(result.requests).toHaveLength(1)
      expect(result.incomplete).toEqual([])
      expect(result.fallbacks).toBe(0)
      if (events[1] === toolStart) {
        expect(result.assistants).toHaveLength(0)
      } else {
        expect(result.assistants).toHaveLength(1)
        expect(result.assistants[0]?.message.content[0]).toMatchObject({ text: 'partial' })
      }
    }
  })
  async function resetStream(events: Parameters<typeof sse>[0]) {
    const bytes = new Uint8Array(await sse(events).arrayBuffer())
    let sent = false
    const body = new ReadableStream({
      pull(controller) {
        if (sent) {
          controller.error(new TypeError('terminated', {
            cause: Object.assign(new Error('socket closed'), { code: 'UND_ERR_SOCKET' }),
          }))
        } else {
          sent = true
          controller.enqueue(bytes)
        }
      },
    })
    return new Response(body, {
      headers: { 'content-type': 'text/event-stream' },
    })
  }
  test('child stream resets before the first complete text block stay streaming', async () => {
    for (const events of [[messageStart], text.slice(0, -1)]) {
      const result = await runQuery({}, await resetStream(events),
        undefined, undefined, [], undefined, 'Stream interrupted at ' + events.length, undefined,
        'atest339' as Parameters<typeof queryModelWithStreaming>[0]['options']['agentId'],
      )
      expect(result.incomplete).toEqual(['truncated'])
      expect(result.requests).toHaveLength(1)
      expect(result.fallbacks).toBe(0)
      expect(result.assistants).toHaveLength(0)
    }
  })
  test('continues completed text after a socket reset instead of replaying the prompt', async () => {
    const result = await runQuery({}, await resetStream(text))
    expect(result.requests).toHaveLength(1)
    expect(result.fallbacks).toBe(0)
    expect(result.incomplete).toEqual(['truncated'])
    expect(result.assistants).toHaveLength(1)
    expect(result.assistants[0]?.message.content[0]).toMatchObject({ text: 'partial' })
  })
  test('a child with no completed blocks can still fall back after exhausting streaming retries', async () => {
    const result = await runQuery({}, await resetStream([messageStart]),
      undefined, undefined, [], undefined, 'Repeated child stream resets', undefined,
      'atest339' as Parameters<typeof queryModelWithStreaming>[0]['options']['agentId'], true,
    )
    expect(result.requests.map(request => Boolean(request.stream))).toEqual([true, false])
    expect(result.incomplete).toEqual([])
    expect(result.assistants[0]?.message.content).toEqual(responseMessage.content)
  })
  test.each(['api_error', 'overloaded_error'])(
    'keeps completed text and reports a mid-stream %s without replay',
    async (type: string) => {
      const result = await runQuery({}, sse([...text, {
        type: 'error', error: { type, message: 'Server unavailable' },
      }]))
      expect(result.requests).toHaveLength(1)
      expect(result.fallbacks).toBe(0)
      expect(result.incomplete).toEqual([])
      expect(result.assistants).toHaveLength(2)
      expect(result.assistants[0]?.message.content[0]).toMatchObject({ text: 'partial' })
      expect(result.assistants[1]).toMatchObject({
        isApiErrorMessage: true, error: 'server_error',
      })
      expect(result.assistants[1]?.message.content[0]).toMatchObject({
        text: expect.stringContaining('may be incomplete'),
      })
    },
  )
  test('still recovers when the server failed before the first complete block', async () => {
    const result = await runQuery({}, sse([...text.slice(0, -1), streamError]))
    expect(result.fallbacks).toBe(1)
    expect(result.assistants[0]?.message.content).toEqual(responseMessage.content)
  })
  test.each([false, true])('subagent server interruption respects recovery disabled=%s', async (disabled: boolean) => {
    const result = await runQuery(
      { moss_disable_nonstreaming_fallback: disabled }, sse([...text, streamError]),
      undefined, undefined, [], undefined, 'Interrupt a child agent', undefined,
      'atest338' as Parameters<typeof queryModelWithStreaming>[0]['options']['agentId'],
    )
    expect(result.requests).toHaveLength(1)
    expect(result.fallbacks).toBe(0)
    expect(result.incomplete).toEqual(disabled ? [] : ['truncated'])
    expect(result.assistants).toHaveLength(disabled ? 2 : 1)
    expect(result.assistants[0]?.message.content[0]).toMatchObject({ text: 'partial' })
  })
  test('recognize a duplicate stop for a completed text block', async () => {
    expect((await runQuery({}, sse([...text, stop]))).incomplete).toEqual(['malformed'])
  })
  test.each([{ ...toolInput, index: 1 }, { ...stop, index: 1 }])(
    'retain the completed text when the next $type lacks a start',
    async event => {
      const result = await runQuery({}, sse([...text, event]))
      expect(result.fallbacks).toBe(0)
      expect(result.assistants[0]?.message.content[0]).toMatchObject({ type: 'text', text: 'partial' })
      expect(result.incomplete).toEqual(['malformed'])
    },
  )
  test('a missing start before any output still falls back', async () => {
    const result = await runQuery({}, sse([messageStart, toolInput]))
    expect(result.fallbacks).toBe(1)
    expect(result.incomplete).toEqual([])
  })
  test('accept message_stop without a terminal delta', async () => {
    expect((await runQuery({}, sse([...text, { type: 'message_stop' }]))).incomplete).toEqual([])
  })
  test('accept a terminal delta without message_stop', async () => {
    expect((await runQuery({}, sse([...text, {
      type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 5 },
    }]))).incomplete).toEqual([])
  })
  test('finalizes all streamed blocks with captured native usage despite zero billing placeholders', async () => {
    const finalUsage = { input_tokens: 3, cache_read_input_tokens: 191_863,
      cache_creation_input_tokens: 2565, output_tokens: 1122,
      billing_usage: { source: 'oai_responses', semantic: 'openai',
        openai_usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 195_553,
          prompt_tokens_details: { cached_tokens: 0 } } } }
    const result = await runQuery({}, sse([
      { ...messageStart, message: { ...messageStart.message,
        usage: { input_tokens: 221_624, output_tokens: 0 } } },
      { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
      { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'first' } },
      { type: 'content_block_stop', index: 0 },
      { type: 'content_block_start', index: 1, content_block: { type: 'text', text: '' } },
      { type: 'content_block_delta', index: 1, delta: { type: 'text_delta', text: 'second' } },
      { type: 'content_block_stop', index: 1 },
      { type: 'message_delta', delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: finalUsage },
      { type: 'message_stop' },
    ]))
    expect(result.requests).toHaveLength(1)
    expect(result.assistants).toHaveLength(2)
    for (const message of normalizeMessages(result.assistants)) {
      expect(message.type).toBe('assistant')
      if (message.type === 'assistant') expect(message.message).toMatchObject({
        usage: { input_tokens: 3, cache_read_input_tokens: 191_863,
          cache_creation_input_tokens: 2565, output_tokens: 1122 }, stop_reason: 'end_turn',
      })
    }
  })

  test('404 recovery shares the streaming request attempt budget', async () => {
    const result = await runQuery({}, new Response(JSON.stringify({ error: { message: 'stream endpoint unavailable' } }), { status: 404 }), undefined, new RetryBudget({ maxAttempts: 1 }))
    expect(result.requests).toHaveLength(1)
    expect(JSON.stringify(result.assistants)).toContain('达到尝试次数上限')
  })
  test('an emitted tool call prevents automatic replay even when recovery is enabled', async () => {
    const result = await runQuery({ moss_streaming_tool_execution: true, moss_disable_nonstreaming_fallback: false }, sse([
      messageStart, toolStart, toolInput, { type: 'content_block_stop', index: 0 }, streamError,
    ]))
    expect(result.requests).toHaveLength(1)
    expect(result.fallbacks).toBe(0)
    expect(result.assistants.flatMap(message => message.message.content).filter(block => block.type === 'tool_use')).toHaveLength(1)
  })
  test.each([
    [false, false], [true, false], [false, true], [true, true],
  ])('streaming tools %s and recovery disabled %s are independent', async (streaming, disabled) => {
    const result = await runQuery({
      moss_streaming_tool_execution: streaming,
      moss_disable_nonstreaming_fallback: disabled,
    })
    expect(result.requests.map(request => Boolean(request.stream)))
      .toEqual(disabled ? [true] : [true, false])
    expect(result.fallbacks).toBe(disabled ? 0 : 1)
    expect(result.assistants).toHaveLength(1)
    if (disabled) expect(result.assistants[0]?.isApiErrorMessage).toBe(true)
    else expect(result.assistants[0]?.message.content).toEqual(responseMessage.content)
  })

  test.each([
    ['empty HTTP 200', () => sse([])],
    ['non-SSE HTTP 200', () => new Response('{}', { headers: { 'content-type': 'application/json' } })],
    ['message_start only', () => sse([messageStart])],
    ['unfinished tool arguments', () => sse([messageStart, toolStart, toolInput])],
  ] as const)('legacy settings recover %s after a previous tool succeeded', async (_name, response) => {
    const result = await runQuery({ moss_streaming_tool_execution: true }, response())
    expect(result.requests.map(request => Boolean(request.stream))).toEqual([true, false])
    expect(result.assistants[0]?.message.content).toEqual(responseMessage.content)
  })

  test('keeps the explicit environment opt-out authoritative', async () => {
    process.env.CLAUDE_CODE_DISABLE_NONSTREAMING_FALLBACK = '1'
    const result = await runQuery({ moss_disable_nonstreaming_fallback: false })
    expect(result.requests).toHaveLength(1)
    expect(result.fallbacks).toBe(0)
    expect(result.assistants[0]?.isApiErrorMessage).toBe(true)
  })

  test('an explicit opt-out prevents recovery from replaying an emitted tool call', async () => {
    const result = await runQuery({
      moss_streaming_tool_execution: true, moss_disable_nonstreaming_fallback: true,
    }, sse([
      messageStart, toolStart, toolInput,
      { type: 'content_block_stop', index: 0 }, streamError,
    ]))
    expect(result.requests).toHaveLength(1)
    expect(result.fallbacks).toBe(0)
    expect(result.assistants.flatMap(message => message.message.content)
      .filter(block => block.type === 'tool_use')).toHaveLength(1)
    expect(result.assistants.at(-1)?.isApiErrorMessage).toBe(true)
  })

  test('the opt-out still permits a fresh call with the same tool and arguments', async () => {
    const result = await runQuery({
      moss_streaming_tool_execution: true, moss_disable_nonstreaming_fallback: true,
    }, sse([
      messageStart, toolStart, toolInput,
      { type: 'content_block_stop', index: 0 },
      { type: 'message_delta', delta: { stop_reason: 'tool_use', stop_sequence: null }, usage: { output_tokens: 5 } },
      { type: 'message_stop' },
    ]))
    expect(result.requests).toHaveLength(1)
    expect(result.fallbacks).toBe(0)
    expect(result.assistants[0]?.message.content).toMatchObject([{
      type: 'tool_use', name: 'Bash', input: { command: 'generate-pdfs' },
    }])
  })

  test('a valid empty end_turn does not trigger recovery', async () => {
    const result = await runQuery({}, sse([
      messageStart,
      { type: 'message_delta', delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 0 } },
      { type: 'message_stop' },
    ]))
    expect(result.requests).toHaveLength(1)
    expect(result.assistants).toHaveLength(0)
  })

  test('a failed fallback reports an error once instead of looping', async () => {
    const result = await runQuery({}, sse([]), new Response('{}', {
      headers: { 'content-type': 'application/json' },
    }))
    expect(result.requests).toHaveLength(2)
    expect(result.fallbacks).toBe(1)
    expect(result.assistants).toHaveLength(1)
    expect(result.assistants[0]?.isApiErrorMessage).toBe(true)
  })
})
