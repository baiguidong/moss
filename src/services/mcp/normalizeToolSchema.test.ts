import { expect, test } from 'bun:test'
import type { Tool } from '@modelcontextprotocol/sdk/types.js'
import { normalizeToolSchema, schemaRejection, toolRejection } from './normalizeToolSchema.js'

const a = { properties: { x: { type: 'number' }, a: {} }, required: ['x', 'a'] }
const b = { properties: { x: { type: 'string' }, b: {} }, required: ['x', 'b'] }
function normalize(inputSchema: Tool['inputSchema']) {
  return normalizeToolSchema({ inputSchema, description: 'fixture' })
}

test('enforces the tool name limit after applying the server prefix', () => {
  const prefix = 'mcp__sample__'
  const name = 'x'.repeat(128 - prefix.length)
  const schema = { type: 'object' as const, properties: {} }
  expect(toolRejection(prefix + name, schema)).toBeUndefined()
  expect(toolRejection(prefix + name + 'x', schema)).toContain('128')
  expect(toolRejection(name + 'x', schema)).toBeUndefined()
})

test('reject only invalid top-level keys and meta-schema violations', () => {
  expect(schemaRejection({ type: 'object', properties: { 'bad key': {} } })).toContain('property key')
  const invalid = { type: 'object' as const, properties: { field: { type: 'bad' } } }
  expect(schemaRejection(invalid)).toContain('schema/properties/field/type')
  expect(schemaRejection({ ...invalid, $schema: 'http://json-schema.org/draft-07/schema#' })).toBeUndefined()
  expect(schemaRejection({ type: 'object', properties: { field: { type: 'string', pattern: '[' } } })).toBeUndefined()
})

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
