import { expect, test } from 'bun:test'
import { outputSchema, MCPTool, type Output } from './MCPTool.js'

test('terminal MCP results preserve strings, text and image blocks while rejecting malformed history', () => {
  const schema = outputSchema()
  const blocks: Output = [
    { type: 'text', text: 'done' },
    { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'abc' } },
  ]
  expect(schema.parse('old text')).toBe('old text')
  expect(schema.parse(blocks)).toEqual(blocks)
  expect(schema.parse([])).toEqual([])
  expect(MCPTool.isResultTruncated?.(schema.parse(blocks))).toBe(false)
  for (const value of [null, 3, {}, [null], [{ type: 'image' }], [{ type: 'text', text: {} }]]) {
    expect(schema.safeParse(value).success).toBe(false)
  }
})
