import { describe, expect, mock, test } from 'bun:test'
import { z } from 'zod/v4'

mock.module('color-diff-napi', () => ({
  ColorDiff: {}, ColorFile: {}, getSyntaxTheme: () => ({}),
}))

const { createAssistantMessage, createUserMessage, ensureToolResultPairing, normalizeContentFromAPI, normalizeMessagesForAPI } =
  await import('./messages.js')

test('decode only declared top-level JSON containers in streamed tool inputs', () => {
  const name = 'mcp__fixture__probe'
  const properties = {
    ids: { type: ['array', 'null'] },
    args: { anyOf: [{ type: 'object' }, { type: 'null' }] },
    bad: { type: 'array' }, wrong: { type: 'object' }, text: { type: 'string' },
  }
  const raw = { ids: ' [1,2] ', args: '{"nested":"[1]"}', bad: '[bad', wrong: '[1]', text: '[1]', extra: '{}' }
  const [block] = normalizeContentFromAPI([
    { type: 'tool_use', id: 'fixture', name, input: JSON.stringify(raw) },
  ] as never, [{ name, inputJSONSchema: { type: 'object', properties } }] as never)
  expect(block).toMatchObject({ input: { ...raw, ids: [1, 2], args: { nested: '[1]' } } })
})

test('built-in tools receive structured arguments before validation without mutating the source', () => {
  const name = 'fixture'
  const inputSchema = z.object({ items: z.array(z.number()), label: z.string() })
  const input = Object.freeze({ items: '[3]', label: '{"text":1}' })
  const [block] = normalizeContentFromAPI([
    { type: 'tool_use', id: 'fixture', name, input },
  ] as never, [{ name, inputSchema }] as never)
  expect(block?.type).toBe('tool_use')
  if (block?.type !== 'tool_use') throw new Error('missing call')
  expect(inputSchema.parse(block.input)).toEqual({ items: [3], label: input.label })
  expect(input.items).toBe('[3]')
})

test('an unserializable schema does not skip removal of model-supplied answers', () => {
  const name = 'AskUserQuestion'
  const inputSchema = z.string().transform(value => value.length)
  const [block] = normalizeContentFromAPI([
    { type: 'tool_use', id: 'fixture', name, input: { questions: '[]', answers: '{"fake":"answer"}' } },
  ] as never, [{ name, inputSchema }] as never)
  expect(block?.type === 'tool_use' && block.input).toEqual({ questions: '[]' })
})

test('hide unavailable SendMessage routing only in generated Agent receipts', () => {
  for (const text of [
    "agentId: abc (use SendMessage with to: 'abc' to continue this agent)\n<usage>total_tokens: 5</usage>",
    "Async agent launched successfully.\nagentId: abc (internal ID - do not mention to user. Use SendMessage with to: 'abc' to continue this agent.)\nThe agent is working in the background.",
  ]) {
    const tool = createAssistantMessage({ content: [{ type: 'tool_use', name: 'Agent', id: 'worker', input: {} }] })
    const reply = createUserMessage({ content: [{ type: 'tool_result', tool_use_id: 'worker', content: [
      { type: 'text', text: 'The SendMessage documentation' }, { type: 'text', text },
    ] }] })
    const hidden = JSON.stringify(normalizeMessagesForAPI([tool, reply], [{ name: 'Agent' }] as never))
    expect(hidden).not.toContain('SendMessage with to:')
    expect(hidden).toContain('agentId: abc')
    expect(hidden).toContain('The SendMessage documentation')
    const enabled = JSON.stringify(normalizeMessagesForAPI([tool, reply], [{ name: 'SendMessage' }] as never))
    expect(enabled).toContain('SendMessage with to:')
  }
})

test('discard malformed text but preserve valid text, thinking and signatures from a gateway', () => {
  const text = { type: 'text', text: '  ', citations: null } as const
  const thinking = { type: 'thinking', thinking: 'ok', signature: 'sig' } as const
  const input = [
    { type: 'text' }, { type: 'text', text: 0 }, text, thinking,
    { type: 'thinking', signature: 'signed' },
    { type: 'thinking', thinking: 'kept', signature: null },
    { type: 'text', text: 'done', citations: null },
  ]
  const output = normalizeContentFromAPI(input as never, [])
  expect(output).toEqual([
    text, thinking,
    { type: 'thinking', thinking: '', signature: 'signed' },
    { type: 'thinking', thinking: 'kept', signature: '' },
    { type: 'text', text: 'done', citations: null },
  ])
  expect(output[0]).toBe(text)
  expect(output[1]).toBe(thinking)
})

test('overlong tool names fit the wire limit without dispatching a matching prefix', () => {
  const prefix = 'a'.repeat(200)
  const bad = { type: 'tool_use', id: 'bad', name: prefix + 'z', input: {} } as const
  const normal = { ...bad, name: prefix }
  expect(normalizeContentFromAPI([bad, normal] as never, [])).toEqual([normal, normal])
  const tools = [{ name: 'other', aliases: [prefix] }]
  expect(normalizeContentFromAPI([bad] as never, tools as never)).toEqual([{ ...bad, name: 'tool_name_missing' }])
  const prior = createAssistantMessage({ content: [bad] })
  expect(normalizeMessagesForAPI([prior], [])[0]).toMatchObject({ message: { content: [normal] } })
  expect(bad.name).toHaveLength(201)
})

test('tool history repairs malformed parameter names without editing the original input', () => {
  const input = { 'hi\ud83d': 1, nested: [{ 'lo\udc00': 2, 'ok\ud83d\ude00': 3 }] }
  const block = { type: 'tool_use', id: 'nested', name: 'Read', input } as const
  const prior = createAssistantMessage({ content: [block] })
  const history = normalizeMessagesForAPI([prior], [])
  expect(history[0]).toMatchObject({ message: { content: [{
    input: { 'hi\ufffd': 1, nested: [{ 'lo\ufffd': 2, 'ok\ud83d\ude00': 3 }] },
  }] } })
  expect(Object.keys(input)).toEqual(['hi\ud83d', 'nested'])
  expect(Object.keys(input.nested[0]!)).toEqual(['lo\udc00', 'ok\ud83d\ude00'])
})

test('tool history keeps the last parameter when repaired names collide', () => {
  for (const input of [{ 'a\ufffd': 1, 'a\ud800': 2 }, { 'a\ud800': 1, 'a\ufffd': 2 }]) {
    const block = { type: 'tool_use', id: 'collision', name: 'Read', input } as const
    const prior = createAssistantMessage({ content: [block] })
    const history = normalizeMessagesForAPI([prior], [])
    expect(history[0]).toMatchObject({ message: { content: [{ input: { 'a\ufffd': 2 } }] } })
  }
})

test('invalid streamed parameters cannot turn into an empty tool call', () => {
  const normalize = (input: string) => normalizeContentFromAPI([
    { type: 'tool_use', name: 'Read', id: 'bad-input', input },
  ] as never, [])
  for (const input of ['{"file_path":"C:\\Users\\unicorn"}', '{"file_path":', 'x'.repeat(4096)]) {
    expect(normalize(input)[0]).toMatchObject({
      input: { __unparsedToolInput: { raw: input.slice(0, 2048), len: input.length } },
    })
  }
  for (const input of ['', '{}', 'null']) expect(normalize(input)[0]).toMatchObject({ input: {} })
})

test('malformed tool names get an unavailable name without changing sibling calls', () => {
  const read = { type: 'tool_use', id: 'ok', name: 'Read', input: {} }
  for (const name of [null, undefined, 1, ['Read'], { name: 'Read' }]) {
    const bad = { ...read, id: 'bad', name, input: '{}' }
    expect(normalizeContentFromAPI([bad, read] as never, [])).toEqual([
      { ...bad, name: 'tool_name_missing', input: {} },
      read,
    ])
    expect(bad.name).toBe(name)
  }
  const tools = [{ name: 'tool_name_missing', aliases: ['tool_name_missing_1'] }]
  const bad = { ...read, name: null }
  expect(normalizeContentFromAPI([bad] as never, tools as never)).toEqual([
    { ...bad, name: 'tool_name_missing_2' },
  ])
})

test('a thinking history reset preserves new signatures and old text across resume', () => {
  const old = assistant([
    { type: 'redacted_thinking', data: 'stale' },
    { type: 'thinking', thinking: 'before', signature: 'old' },
    { type: 'text', text: 'kept' },
  ], 'old')
  const fresh = { type: 'thinking', thinking: 'after', signature: 'new' }
  const messages = [
    createUserMessage({ content: 'first' }), old, createUserMessage({ content: 'retry' }),
    { ...assistant([fresh], 'next'), resetThinkingHistory: true },
    assistant([{ type: 'text', text: 'answer' }], 'next'),
    createUserMessage({ content: 'continue' }),
  ]
  const result = normalizeMessagesForAPI(JSON.parse(JSON.stringify(messages)))
  expect(result.filter(m => m.type === 'assistant').map(m => m.message.content)).toEqual([
    [{ type: 'text', text: 'kept' }],
    [fresh, { type: 'text', text: 'answer' }],
  ])
  expect(old.message.content).toHaveLength(3)
})

function assistant(content: unknown[], id: unknown) {
  const message = createAssistantMessage({ content: content as never })
  // Compatible gateways and older transcripts can omit the response ID.
  message.message.id = id as string
  return message
}

const call = (id: string) => ({ type: 'tool_use', id, name: 'Bash', input: { command: 'df' } })
const result = (id: string) => createUserMessage({
  content: [{ type: 'tool_result', tool_use_id: id, content: 'Filesystem ...' }],
})

test('replay discards invalid tool ids and their replies without losing parallel tools', () => {
  for (const id of [undefined, null, 3, '', 'bad id', 'z'.repeat(129)]) {
    const good = call('ok')
    const original = assistant([{ ...call('bad'), id }, good], 'both')
    const wire = ensureToolResultPairing(normalizeMessagesForAPI([
      original, result(id as string), result('ok'),
    ]))
    expect(wire[0]!.message.content).toEqual([good])
    expect(wire[1]!.message.content).toEqual(result('ok').message.content)
    expect(original.message.content).toHaveLength(2)
  }
})

test('replay repairs broken text without changing a valid pair or the saved source', () => {
  const bad = 'sample\ud83d\ude00\ud800'
  const original = createUserMessage({ content: bad })
  const wire = normalizeMessagesForAPI([original])
  expect(wire[0]!.message.content).toEqual('sample\ud83d\ude00\ufffd')
  expect(original.message.content).toBe(bad)
})

test('replay repairs missing tool names without consuming a registered name or alias', () => {
  const tools = [{ name: 'tool_name_missing', aliases: ['tool_name_missing_1'] }]
  for (const name of [undefined, null, 7, true, {}, '', 'bad name']) {
    const bad = { ...call('bad'), name }
    const original = assistant([bad], 'stored')
    const history = [original, result('bad')]
    const wire = normalizeMessagesForAPI(history, tools as never)
    expect(wire[0]!.message.content).toEqual([{ ...bad, name: 'tool_name_missing_2' }])
    expect(wire[1]!.message.content).toEqual(history[1]!.message.content)
    expect(normalizeMessagesForAPI(wire, tools as never)).toEqual(wire)
    expect(original.message.content[0]).toEqual(bad)
  }
})

test('wrap non-object tool inputs only in API history and bound the preview', () => {
  const good = call('ok')
  const tools = [{ name: 'Bash' }]
  for (const input of [[1], false, 4, 'x'.repeat(3000), null]) {
    const bad = { ...call('bad'), input }
    const raw = JSON.stringify(input)
    const wrapped = { __unparsedToolInput: { raw: raw.slice(0, 2048), len: raw.length } }
    const original = assistant([bad, good], 'parallel')
    const history = [original, result('bad'), result('ok')]
    for (const available of [tools, []]) {
      const wire = normalizeMessagesForAPI(history, available as never)
      expect(wire[0]!.message.content).toEqual([{ ...bad, input: wrapped }, good])
      expect(normalizeMessagesForAPI(wire, available as never)).toEqual(wire)
    }
    expect(original.message.content[0]).toEqual(bad)
  }
})

test('empty text cannot turn an orphaned thinking block into a standalone reply', () => {
  const empty = { type: 'text', text: '' }
  const thinking = { type: 'thinking', thinking: 'reason', signature: 'signature' }
  const text = { type: 'text', text: 'answer' }
  const prior = assistant([empty, thinking], 'split')
  const next = createUserMessage({ content: 'next' })
  expect(normalizeMessagesForAPI([prior, next])).toEqual([next])
  const merged = normalizeMessagesForAPI([prior, assistant([text], 'split'), next])
  expect(merged[0]!.message.content).toEqual([thinking, text])
  expect(prior.message.content).toEqual([empty, thinking])
})

test('remove blank text beside valid assistant blocks without rewriting history', () => {
  const text = (text: string) => ({ type: 'text', text, citations: null })
  const thinking = { type: 'thinking', thinking: 'reason', signature: 'sig' }
  const content = [text(''), thinking, text(' '), text(''), text('answer'), call('one'), text('')]
  const input = assistant(content, 'response')
  const normalized = normalizeMessagesForAPI([input, result('one')])
  expect(normalized[0]!.message.content).toEqual([thinking, text('answer'), call('one')])
  expect(input.message.content).toHaveLength(7)
  expect(normalizeMessagesForAPI(normalized)).toEqual(normalized)
})

test('strip whitespace-only blocks across streamed fragments but keep signed thinking and padded text', () => {
  const thinking = { type: 'thinking', thinking: 'reason', signature: 'sig' }
  const blank = { type: 'text', text: '\n \t' }
  const padded = { type: 'text', text: '  answer  \n' }
  const literal = { type: 'text', text: '[Empty text removed]' }
  const next = createUserMessage({ content: 'next' })
  const fragments = [thinking, blank, padded, blank, literal, blank].map(block =>
    assistant([block], 'split'),
  )
  const original = structuredClone(fragments)
  const wire = normalizeMessagesForAPI([...fragments, next])
  expect(wire[0]!.message.content).toEqual([thinking, padded, literal])
  expect(wire[1]).toEqual(next)
  expect(normalizeMessagesForAPI(wire)).toEqual(wire)
  expect(fragments).toEqual(original)
  expect(normalizeMessagesForAPI([assistant([blank, thinking], 'lone'), next])).toEqual([next])
})

test('send error images with a failure notice without changing the transcript', () => {
  const image = {
    type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'AAAA' },
  } as const
  const error = { type: 'text', text: 'failed to save' } as const
  const input = createUserMessage({
    content: [
      { type: 'tool_result', tool_use_id: 'one', content: [error, image], is_error: true },
      { type: 'tool_result', tool_use_id: 'two', content: 'denied', is_error: true },
    ],
  })
  const original = structuredClone(input.message.content)
  const output = normalizeMessagesForAPI([input])
  expect(output[0]!.message.content).toEqual([
    { type: 'tool_result', tool_use_id: 'one', is_error: false, content: [
      { type: 'text', text: 'This tool call failed.\n' }, error, image,
    ] },
    { type: 'tool_result', tool_use_id: 'two', content: 'denied', is_error: true },
  ])
  expect(input.message.content).toEqual(original)
  expect(normalizeMessagesForAPI(output)).toEqual(output)
})

describe('assistant response boundaries', () => {
  for (const id of [undefined, null, '']) {
    test(`keeps repeated df requests after the previous answer when response ID is ${String(id)}`, () => {
      const messages = [
        createUserMessage({ content: '执行 df 命令，并将完整结果发送给我' }),
        assistant([call('first')], id),
        result('first'),
        assistant([{ type: 'text', text: 'Filesystem ...' }], id),
        createUserMessage({ content: '执行 df 命令，并将完整结果发送给我' }),
        assistant([call('second')], id),
        result('second'),
      ]
      const normalized = normalizeMessagesForAPI(messages)
      expect(normalized.map(m => m.message.content)).toEqual(messages.map(m => m.message.content))
      expect(normalized.at(-1)?.message.content).toEqual(result('second').message.content)
    })
  }

  test('does not replay the summary instruction after successful edits in an older transcript', () => {
    const messages = [
      createUserMessage({ content: 'Run df' }),
      assistant([call('df')], undefined), result('df'),
      assistant([{ type: 'text', text: 'Filesystem ...' }], undefined),
      createUserMessage({ content: 'Update the session notes using Edit, then stop.' }),
      assistant([{ type: 'tool_use', id: 'edit', name: 'Edit', input: {
        file_path: '/summary.md', old_string: 'pending', new_string: 'done',
      } }], undefined),
      createUserMessage({ content: [{ type: 'tool_result', tool_use_id: 'edit', content: 'Updated successfully.' }] }),
    ]
    const normalized = normalizeMessagesForAPI(messages)
    expect(normalized.map(m => m.message.content)).toEqual(messages.map(m => m.message.content))
  })

  test('still merges streamed blocks with a real shared response ID across tool results', () => {
    const messages = [
      createUserMessage({ content: 'Inspect two filesystems' }),
      assistant([call('a')], 'response-a'), result('a'),
      assistant([call('b')], 'response-a'), result('b'),
      assistant([{ type: 'text', text: 'Done' }], 'response-b'),
    ]
    const normalized = normalizeMessagesForAPI(messages)
    expect(normalized.map(m => m.type)).toEqual(['user', 'assistant', 'user', 'assistant'])
    expect(normalized[1]?.message.content).toEqual([call('a'), call('b')])
    expect(normalized.at(-1)?.message.content).toEqual([{ type: 'text', text: 'Done' }])
  })

  test('preserves all results for adjacent blocks from an older stream without IDs', () => {
    const messages = [
      createUserMessage({ content: 'Inspect filesystems' }),
      assistant([call('a')], undefined),
      assistant([call('b')], undefined),
      result('a'), result('b'),
      assistant([{ type: 'text', text: 'Done' }], undefined),
      createUserMessage({ content: 'Update the session notes' }),
    ]
    const normalized = normalizeMessagesForAPI(messages)
    const paired = ensureToolResultPairing(normalized)
    expect(paired).toEqual(normalized)
    expect(paired[1]?.message.content).toEqual([call('a'), call('b')])
    expect(paired[2]?.message.content).toEqual([
      ...(result('a').message.content as unknown[]),
      ...(result('b').message.content as unknown[]),
    ])
    expect(paired.at(-1)?.message.content).toBe('Update the session notes')
  })
})
