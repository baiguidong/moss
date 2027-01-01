import { expect, test } from 'bun:test'
import { addStructuredContent } from './mcpResult.js'

test('MCP tool results include structured content for object outputs', () => {
  const result = addStructuredContent({ content: [{ type: 'text', text: '{}' }] }, { ok: true })
  expect(result.structuredContent).toEqual({ ok: true })
})

test('MCP tool results keep text-only outputs unchanged', () => {
  const result = addStructuredContent({ content: [{ type: 'text', text: 'done' }] }, 'done')
  expect(result).not.toHaveProperty('structuredContent')
})
