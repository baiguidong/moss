import { afterEach, beforeEach, expect, spyOn, test } from 'bun:test'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { snapshotSideQuestionMessages, sideQuestionApiMessages, runSideQuestion } from './sideQuestion'
import { createAssistantMessage, createUserMessage } from './messages'
import { getEmptyToolPermissionContext } from '../Tool'

test('side snapshot fills only missing receipts as unknown and does not mutate main history', () => {
  const messages = [createUserMessage({ content: 'task' }), createAssistantMessage({ content: [
    { type: 'tool_use', id: 'finished', name: 'Read', input: {} },
    { type: 'tool_use', id: 'pending', name: 'Bash', input: {} },
  ] }), createUserMessage({ content: [{ type: 'tool_result', tool_use_id: 'finished', content: 'actual content' }] })]
  const before = JSON.stringify(messages)
  const snapshot = snapshotSideQuestionMessages(messages)
  expect(JSON.stringify(messages)).toBe(before)
  const text = JSON.stringify(snapshot)
  expect(text).toContain('actual content')
  expect(text).toContain('outcome are unknown')
  expect(text.match(/"tool_use_id":"finished"/g)).toHaveLength(1)
  expect(text.match(/"tool_use_id":"pending"/g)).toHaveLength(1)
  const apiCopy = JSON.stringify(sideQuestionApiMessages(messages))
  expect(apiCopy).not.toContain('"type":"tool_use"')
  expect(apiCopy).not.toContain('"type":"tool_result"')
  expect(apiCopy).toContain('actual content')
  expect(apiCopy).toContain('outcome are unknown')
})

const envKeys = ['MOSS_CONFIG_DIR', 'MOSS_FEATURE_FLAG_OVERRIDES', 'MOSS_MODEL_AUTH_TOKEN', 'MOSS_MODEL_BASE_URL', 'ANTHROPIC_API_KEY', 'CLAUDE_CODE_TEST_FIXTURES_ROOT', 'VCR_RECORD']
let previous: Record<string, string | undefined>, temp: string, macro: any, fetchMock: ReturnType<typeof spyOn> | undefined
beforeEach(async () => {
  previous = Object.fromEntries(envKeys.map(key => [key, process.env[key]]))
  macro = (globalThis as any).MACRO; (globalThis as any).MACRO = { VERSION: 'test' }
  temp = await mkdtemp(join(tmpdir(), 'moss-side-question-'))
  Object.assign(process.env, { MOSS_CONFIG_DIR: temp, CLAUDE_CODE_TEST_FIXTURES_ROOT: temp, VCR_RECORD: '1', MOSS_FEATURE_FLAG_OVERRIDES: '{}',
    MOSS_MODEL_AUTH_TOKEN: 'fixture-token', MOSS_MODEL_BASE_URL: 'https://model.invalid', ANTHROPIC_API_KEY: 'fixture-key' })
})
afterEach(async () => {
  fetchMock?.mockRestore(); fetchMock = undefined
  for (const [key, value] of Object.entries(previous)) { if (value === undefined) delete process.env[key]; else process.env[key] = value }
  if (macro === undefined) delete (globalThis as any).MACRO; else (globalThis as any).MACRO = macro
  await rm(temp, { recursive: true, force: true })
})
function stream(blocks: any[], stop = 'end_turn') {
  const events = [ { type: 'message_start', message: { id: 'side-fixture', type: 'message', role: 'assistant', model: 'fixture-model', content: [], stop_reason: null, usage: { input_tokens: 10, output_tokens: 0 } } },
    ...blocks.flatMap((block, index) => [
      { type: 'content_block_start', index, content_block: block.type === 'tool_use' ? { ...block, input: {} } : { ...block, text: '' } },
      { type: 'content_block_delta', index, delta: block.type === 'tool_use' ? { type: 'input_json_delta', partial_json: JSON.stringify(block.input) } : { type: 'text_delta', text: block.text } },
      { type: 'content_block_stop', index },
    ]),
    { type: 'message_delta', delta: { stop_reason: stop, stop_sequence: null }, usage: { output_tokens: 10 } }, { type: 'message_stop' } ]
  return new Response(events.map(event => `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`).join(''), { headers: { 'content-type': 'text/event-stream' } })
}
function params() {
  return { systemPrompt: [] as any, userContext: {}, systemContext: {}, forkContextMessages: [createUserMessage({ content: 'session A task' })],
    toolUseContext: { options: { mainLoopModel: 'fixture-model', thinkingConfig: { type: 'adaptive' }, tools: [{ name: 'Bash', call: () => { throw new Error('must never run') } }] },
      getAppState: () => ({ toolPermissionContext: getEmptyToolPermissionContext() }) } as any }
}
test('isolated side question uses one model request with no tools or executor even if the model returns tool_use', async () => {
  const requests: any[] = []
  fetchMock = spyOn(globalThis, 'fetch').mockImplementation(Object.assign(async (_input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
    requests.push(JSON.parse(String(init?.body)))
    return stream([{ type: 'tool_use', id: 'unexpected', name: 'Bash', input: { command: 'never-execute' } }], 'tool_use')
  }, { preconnect: () => {} }))
  const context = params()
  context.systemPrompt = ['SHARED_IDENTITY', 'MAIN_ONLY_DELIVERY'] as any
  context.toolUseContext.options.mainSessionSystemPrompt = 'MAIN_ONLY_DELIVERY'
  const result = await runSideQuestion({ question: 'why?', cacheSafeParams: context, isolated: true })
  expect(requests).toHaveLength(1)
  expect(JSON.stringify(requests[0].system)).toContain('SHARED_IDENTITY')
  expect(JSON.stringify(requests[0].system)).not.toContain('MAIN_ONLY_DELIVERY')
  expect(requests[0].tools || []).toHaveLength(0)
  expect(result.status).toBe('tool_unavailable')
})
test('a side question keeps the lead-in and explains the unavailable tool', async () => {
  fetchMock = spyOn(globalThis, 'fetch').mockImplementation(Object.assign(async () => stream([
    { type: 'text', text: 'Let me check.' },
    { type: 'tool_use', id: 'unexpected', name: 'Read', input: {} },
  ], 'tool_use'), { preconnect: () => {} }))
  const result = await runSideQuestion({ question: 'why?', cacheSafeParams: params(), isolated: true })
  expect(result.status).toBe('tool_unavailable')
  expect(result.response).toContain('Let me check.')
  expect(result.response).toContain('tried to call Read')
})
test('isolated answers report output limits and use their own abort signal', async () => {
  fetchMock = spyOn(globalThis, 'fetch').mockImplementation(Object.assign(async () => stream([{ type: 'text', text: 'Partial answer' }], 'max_tokens'), { preconnect: () => {} }))
  const context = params()
  const mainAbort = new AbortController(); mainAbort.abort()
  context.toolUseContext.abortController = mainAbort
  const result = await runSideQuestion({ question: 'why?', cacheSafeParams: context, isolated: true, abortController: new AbortController() })
  expect(result.status).toBe('truncated'); expect(result.response).toBe('Partial answer')
  const cancel = new AbortController(); cancel.abort(new Error('cancel only side'))
  await expect(runSideQuestion({ question: 'why?', cacheSafeParams: context, isolated: true, abortController: cancel })).rejects.toThrow('cancel only side')
})

test.each(['auto', 'adaptive', 'disabled'])('gpt-6.1-sol side question inherits effort with %s thinking on the HTTP request', async thinkingType => {
  const requests: any[] = []
  fetchMock = spyOn(globalThis, 'fetch').mockImplementation(Object.assign(async (_input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
    const body = JSON.parse(String(init?.body)); requests.push(body)
    return stream([{ type: 'text', text: 'The worker was stopped.' }])
  }, { preconnect: () => {} }))
  const context = params()
  context.toolUseContext.options.mainLoopModel = 'gpt-6.1-sol'
  context.toolUseContext.options.thinkingConfig = { type: thinkingType }
  context.toolUseContext.getAppState = () => ({ toolPermissionContext: getEmptyToolPermissionContext(), effortValue: 'low' })
  const result = await runSideQuestion({ question: 'Are you generating it?', cacheSafeParams: context, isolated: true })
  expect(requests).toHaveLength(1)
  if (thinkingType === 'auto') expect(requests[0]).not.toHaveProperty('thinking')
  else expect(requests[0].thinking).toEqual({ type: thinkingType })
  expect(requests[0].output_config?.effort).toBe('low')
  expect(requests[0].tools || []).toHaveLength(0)
  expect(result.status).toBe('completed')
  expect(result.response).toBe('The worker was stopped.')
})

test.each(['auto', 'adaptive', 'enabled', 'disabled'])('manual recap inherits %s thinking and effort without exposing tools', async type => {
  const { QueryEngine } = await import('../QueryEngine')
  const context = params()
  context.toolUseContext.options.thinkingConfig = type === 'enabled' ? { type, budgetTokens: 2048 } : { type }
  context.toolUseContext.getAppState = () => ({ toolPermissionContext: getEmptyToolPermissionContext(), effortValue: 'low' })
  const engine = new QueryEngine({
    initialMessages: [...context.forkContextMessages, createAssistantMessage({ content: 'Ready for review.' })],
    userSpecifiedModel: 'gpt-6.2-sol',
  } as any)
  Object.assign(engine, { sideQuestionContext: context })
  const requests: any[] = []
  fetchMock = spyOn(globalThis, 'fetch').mockImplementation(Object.assign(async (_input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
    requests.push(JSON.parse(String(init?.body)))
    return stream([{ type: 'text', text: 'Waiting for review.' }])
  }, { preconnect: () => {} }))
  expect((await engine.recap(new AbortController())).text).toBe('Waiting for review.')
  expect(requests).toHaveLength(1)
  const [request] = requests
  expect(request.model).toBe('gpt-6.2-sol')
  expect(request.output_config?.effort).toBe('low')
  expect(request.tools ?? []).toHaveLength(0)
  if (type === 'auto') expect(request).not.toHaveProperty('thinking')
  else if (type === 'enabled') expect(request.thinking).toEqual({ type, budget_tokens: 2048 })
  else expect(request.thinking).toEqual({ type })
})

test('manual recap follows compaction, completed turns, rewinds and the selected model', async () => {
  const { QueryEngine } = await import('../QueryEngine')
  const { createCompactBoundaryMessage } = await import('./messages')
  const user = (content: string) => createUserMessage({ content })
  const assistant = (content: string) => createAssistantMessage({ content })
  const branch = [user('撤回的发布目标'), assistant('旧答复'), createCompactBoundaryMessage('manual', 500),
    user('现在只发布预览版'), assistant('构建已通过')]
  const engine = new QueryEngine({ initialMessages: branch, userSpecifiedModel: 'fixture-model' } as any)
  Object.assign(engine, { sideQuestionContext: params() })
  const requests: any[] = []
  fetchMock = spyOn(globalThis, 'fetch').mockImplementation(Object.assign(async (_input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
    requests.push(JSON.parse(String(init?.body)))
    return stream([{ type: 'text', text: '等'.repeat(410) }])
  }, { preconnect: () => {} }))
  engine.beginTurnInputs()
  const pending = user('尚未批准签名')
  branch.push(pending)
  const recap = () => engine.recap(new AbortController())
  const result = await recap()
  expect(result.turns).toBe(1)
  expect(Array.from(result.text).length).toBe(400)
  expect(JSON.stringify(requests[0].messages)).toContain('现在只发布预览版')
  expect(JSON.stringify(requests[0].messages)).not.toContain('撤回的发布目标')
  expect(JSON.stringify(requests[0].messages)).not.toContain('尚未批准签名')
  engine.closeTurnInputs()
  await recap()
  expect(requests).toHaveLength(1)
  branch.push(assistant('正在等待批准'))
  expect((await recap()).turns).toBe(2)
  expect(JSON.stringify(requests[1].messages)).toContain('尚未批准签名')
  engine.rewindToUserMessage(pending.uuid)
  // The test VCR keys fixtures by input alone. Exercise the second HTTP adapter call.
  await rm(join(temp, 'fixtures'), { recursive: true, force: true })
  engine.setModel('new-fixture-model')
  await recap()
  expect(requests[2].model).toBe('new-fixture-model')
  expect(JSON.stringify(requests[2].messages)).not.toContain('尚未批准签名')
  await rm(join(temp, 'fixtures'), { recursive: true, force: true })
  await engine.recap(new AbortController(), true)
  await rm(join(temp, 'fixtures'), { recursive: true, force: true })
  await recap()
  expect(requests).toHaveLength(4)
})
