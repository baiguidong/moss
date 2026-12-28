import { expect, spyOn, test } from 'bun:test'
import * as attachments from '../attachments.js'
import { processUserInput, type ProcessUserInputContext } from './processUserInput.js'

test('non-interactive whitespace gets a local warning before attachments and prompt hooks', async () => {
  const context = {
    options: { isNonInteractiveSession: true },
    getAppState: () => ({ sessionHooks: new Map(), toolPermissionContext: { mode: 'default' } }),
  } as unknown as ProcessUserInputContext
  const result = await processUserInput({
    input: ' \t\n\u3000', mode: 'prompt', context, setToolJSX: () => {},
  })
  expect(result.shouldQuery).toBe(false)
  expect(result.resultText).toContain('only whitespace')
  expect(result.messages).toHaveLength(1)
  expect(result.messages[0]).toMatchObject({ type: 'system', content: result.resultText })
})

test('local command failures return their error text to non-interactive callers', async () => {
  const { default: compact } = await import('../../commands/compact/index.js')
  const context = {
    options: { isNonInteractiveSession: true, commands: [compact] },
    messages: [],
    abortController: new AbortController(),
    getAppState: () => ({ sessionHooks: new Map(), toolPermissionContext: { mode: 'default' } }),
  } as unknown as ProcessUserInputContext
  const result = await processUserInput({
    input: '/compact', mode: 'prompt', context, setToolJSX: () => {}, skipAttachments: true,
  })
  expect(result.shouldQuery).toBe(false)
  expect(result.resultText).toBe('Error: No messages to compact')
  expect(result.messages.at(-1)).toMatchObject({
    type: 'system',
    content: '<local-command-stderr>Error: No messages to compact</local-command-stderr>',
  })
})

test('SDK prompts ending in an image load automatic context without replaying earlier mentions', async () => {
  const seen: unknown[] = []
  using mock = spyOn(attachments, 'getAttachmentMessages').mockImplementation(async function* (input: unknown) {
    seen.push(input)
  })
  const context = {
    options: { isNonInteractiveSession: true },
    abortController: new AbortController(),
    getAppState: () => ({ sessionHooks: new Map(), toolPermissionContext: { mode: 'default' } }),
  } as unknown as ProcessUserInputContext
  for (const skipAttachments of [false, true]) {
    const result = await processUserInput({
      input: [{ type: 'text', text: '@note.txt' }, { type: 'image', source: {
        type: 'base64', media_type: 'image/png',
        data: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
      } }],
      mode: 'prompt', context, setToolJSX: () => {}, skipAttachments,
    })
    expect(result.messages[0]).toMatchObject({ message: { content: [{ type: 'text' }, { type: 'image' }] } })
  }
  expect(seen).toEqual([''])
})

test('SDK image failures leave the surrounding prompt and valid images in place', async () => {
  const context = {
    options: { isNonInteractiveSession: true },
    abortController: new AbortController(),
    getAppState: () => ({ sessionHooks: new Map(), toolPermissionContext: { mode: 'default' } }),
  } as unknown as ProcessUserInputContext
  const source = {
    type: 'base64',
    media_type: 'image/png',
    data: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  }
  const start = { type: 'text', text: 'Check this' }
  const end = { type: 'text', text: 'and this' }
  const invalid = [
    { type: 'image' },
    { type: 'image', source: null },
    { type: 'image', source: { type: 'base64' } },
    { type: 'image', source: { ...source, data: 12345 } },
    { type: 'image', source: { ...source, data: [1, 2] } },
    { type: 'image', source: { ...source, media_type: 42 } },
    { type: 'image', source: { ...source, data: '' } },
    { type: 'image', source: { ...source, data: 'YmFk' } },
    { type: 'image', source: { ...source, data: 'R0lGODlh' } },
    { type: 'image', source: { ...source, data: 'UklGRgAAAABXRUJQ' } },
    { type: 'image', source: { ...source, data: Buffer.from(source.data, 'base64').subarray(0, 23).toString('base64') } },
  ]
  const input = [start, ...invalid, { type: 'image', source }, end]
  const original = structuredClone(input)
  const result = await processUserInput({
    input: input as Parameters<typeof processUserInput>[0]['input'],
    mode: 'prompt', context, setToolJSX: () => {}, skipAttachments: true,
  })
  expect(result.shouldQuery).toBe(true)
  expect(result.messages[0]).toMatchObject({
    type: 'user',
    message: {
      content: [
        start,
        ...invalid.map(() => ({
          type: 'text',
          text: expect.stringMatching(/^\[Image could not be processed: [^\n]+\]$/),
        })),
        { type: 'image', source: { type: 'base64', media_type: 'image/png' } },
        end,
      ],
    },
  })
  expect(input).toEqual(original)
})
