import { expect, test } from 'bun:test'
import type { Tool } from '@modelcontextprotocol/sdk/types.js'
import { normalizeToolSchema } from './normalizeToolSchema.js'

const a = { properties: { x: { type: 'number' }, a: {} }, required: ['x', 'a'] }
const b = { properties: { x: { type: 'string' }, b: {} }, required: ['x', 'b'] }
function normalize(inputSchema: Tool['inputSchema']) {
  return normalizeToolSchema({ inputSchema, description: 'fixture' })
}

test('merge common requirements and alternatives from local definitions', () => {
  const input = { type: 'object' as const, $defs: { a, b }, oneOf: [{ $ref: '#/$defs/a' }, { $ref: '#/$defs/b' }] }
  const result = normalize(input)
  expect(result?.inputSchema).toEqual({
    type: 'object', properties: { x: { anyOf: [b.properties.x, a.properties.x] }, a: {}, b: {} },
    required: ['x'], additionalProperties: true, $defs: { a, b },
  })
  expect(result?.description).toContain('exactly one of: (x, a) or (x, b)')
  expect(input).not.toHaveProperty('properties')
})

test('preserve root field definitions and explicit closed objects', () => {
  const result = normalize({ type: 'object', properties: { x: { type: 'boolean' } }, anyOf: [a, b], additionalProperties: false })
  expect(result?.inputSchema.properties?.x).toEqual({ type: 'boolean' })
  expect(result?.inputSchema.additionalProperties).toBe(false)
  expect(result?.description).toContain('at least one')
})

test('allOf requires every listed field and malformed groups are dropped', () => {
  expect(normalize({ type: 'object', allOf: [a, b] })?.inputSchema.required).toEqual(['x', 'a', 'b'])
  expect(normalize({ type: 'object', oneOf: {} })).toBeUndefined()
})
