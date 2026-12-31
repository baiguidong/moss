import { expect, spyOn, test } from 'bun:test'
import { runWithSessionApiOverrides } from '../utils/sessionApiOverrides.js'
import * as client from './api/client.js'
import * as vcr from './vcr.js'
import { countMessagesTokensWithAPI, countTokensViaFastModelFallback } from './tokenEstimation.js'

if (!Object.getOwnPropertyDescriptor(globalThis, 'MACRO')) {
  Reflect.set(globalThis, 'MACRO', { VERSION: 'test' })
}

test('token counts use the actual target model for thinking and redacted history', async () => {
  // Cached counts skip request construction and cannot verify the payload.
  using replay = spyOn(vcr, 'withTokenCountVCR').mockImplementation((_messages, _tools, send) => send())
  const requests: Array<{ model: string; thinking?: unknown }> = []
  using getClient = spyOn(client, 'getAnthropicClient').mockResolvedValue({
    beta: { messages: {
      countTokens: async (body: typeof requests[number]) => {
        requests.push(body)
        return { input_tokens: 42 }
      },
      create: async (body: typeof requests[number]) => {
        requests.push(body)
        return { usage: { input_tokens: 41, cache_read_input_tokens: 1 } }
      },
    } },
  } as unknown as Awaited<ReturnType<typeof client.getAnthropicClient>>)

  const adaptive = { type: 'adaptive' }
  const budget = { type: 'enabled', budget_tokens: 1024 }
  for (const [model, expected] of [
    ['claude-haiku-5-5', adaptive],
    ['claude-sonnet-5-5[1m]', adaptive],
    ['claude-opus-4-7', adaptive],
    ['us.anthropic.claude-opus-4-8-v1:0', adaptive],
    ['claude-opus-4-6', budget],
    ['claude-haiku-4-5', budget],
    ['custom-claude-haiku-5-5-local', budget],
    ['model-5-5', budget],
  ] as const) {
    await runWithSessionApiOverrides({ mossModel: model, mossFastModel: 'claude-haiku-5-5' }, async () => {
      for (const block of [
        { type: 'thinking', thinking: 'sample', signature: 'test' },
        { type: 'redacted_thinking', data: 'sample' },
      ] as const) {
        const messages = [{ role: 'assistant' as const, content: [block] }]
        expect(await countMessagesTokensWithAPI(messages, [])).toBe(42)
        expect(requests.at(-1)?.thinking).toEqual(expected)
        expect(await countTokensViaFastModelFallback(messages, [])).toBe(42)
        expect(requests.at(-1)?.thinking).toEqual(adaptive)
      }
      expect(await countMessagesTokensWithAPI([{ role: 'user', content: 'plain' }], [])).toBe(42)
      expect(requests.at(-1)).not.toHaveProperty('thinking')
    })
  }
  expect(getClient).toHaveBeenCalledTimes(40)
  expect(replay).toHaveBeenCalledTimes(24)
})
