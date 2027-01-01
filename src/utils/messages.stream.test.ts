import { expect, test } from 'bun:test'
import { handleMessageFromStream } from './messages.js'

test('stream request boundaries clear ephemeral state before a retry', () => {
  let streamingToolUses = [{ index: 0, contentBlock: {}, unparsedToolInput: '' }]
  let thinking: { thinking: string; isStreaming: boolean } | null = {
    thinking: 'stale',
    isStreaming: true,
  }
  let text: string | null = 'partial response'

  handleMessageFromStream(
    { type: 'stream_request_start' },
    () => {},
    () => {},
    () => {},
    update => { streamingToolUses = update(streamingToolUses) },
    undefined,
    update => { thinking = update(thinking) },
    undefined,
    update => { text = update(text) },
  )

  expect(streamingToolUses).toEqual([])
  expect(thinking).toBeNull()
  expect(text).toBeNull()
})
