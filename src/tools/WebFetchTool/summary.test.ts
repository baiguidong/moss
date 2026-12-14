import { expect, spyOn, test } from 'bun:test'
import * as api from '../../services/api/claude.js'
import { createAssistantAPIErrorMessage, createAssistantMessage } from '../../utils/messages.js'
import { applyPromptToMarkdown } from './utils.js'

test('the page reader requires a text answer and preserves the text of a successful reply', async () => {
  const query = spyOn(api, 'queryFastModel')
  const read = (signal = new AbortController().signal) =>
    applyPromptToMarkdown('Summarize', 'Page', signal, true, false)
  try {
    for (const content of [[], [{ type: 'text' as const, text: ' \t', citations: null }]]) {
      query.mockResolvedValueOnce(createAssistantMessage({ content }))
      await expect(read()).rejects.toMatchObject({ telemetryMessage: 'web-fetch-apply-no-answer' })
    }
    query.mockResolvedValueOnce(createAssistantMessage({ content: [
      { type: 'thinking', thinking: 'Processing', signature: '' },
      { type: 'text', text: ' First ', citations: null },
      { type: 'text', text: 'second. ', citations: null },
    ] }))
    expect(await read()).toBe(' First second. ')
    const controller = new AbortController()
    controller.abort()
    query.mockResolvedValueOnce(createAssistantMessage({ content: [] }))
    await expect(read(controller.signal)).rejects.toMatchObject({ name: 'AbortError' })
  } finally {
    query.mockRestore()
  }
})

test('an API error from the page reader is a failed tool call', async () => {
  const query = spyOn(api, 'queryFastModel').mockResolvedValueOnce(
    createAssistantAPIErrorMessage({ content: 'API Error: fixture overload' }),
  )
  try {
    const reading = applyPromptToMarkdown('Summarize', 'Page', new AbortController().signal, true, false)
    await expect(reading).rejects.toMatchObject({
      message: 'API Error: fixture overload',
      telemetryMessage: 'web-fetch-apply-api-error',
    })
  } finally {
    query.mockRestore()
  }
})
