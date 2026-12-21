import { expect, test } from 'bun:test'
import { transformMCPResult } from './client'

test('structured MCP results retain images and omit duplicate fallback text', async () => {
  const image = {
    type: 'image', mimeType: 'image/png',
    data: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  }
  const structuredContent = { answer: 42 }
  const fallback = { type: 'text', text: 'duplicate' }
  const result = await transformMCPResult({ structuredContent, content: [fallback, image] }, 'probe', 'fixture')
  expect(result.content).toMatchObject([{ type: 'image' }, { type: 'text', text: '{"answer":42}' }])
  expect((await transformMCPResult({ structuredContent, content: [fallback] }, 'probe', 'fixture')).content)
    .toBe('{"answer":42}')
})
