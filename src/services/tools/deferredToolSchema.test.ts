import { expect, test } from 'bun:test'
import { z } from 'zod/v4'
import {
  buildMcpSchemaErrorHint,
  buildSchemaNotSentHint,
  createDeferredToolPlaceholder,
  omittedToolSchemas,
  recordOmittedToolSchemas,
} from './deferredToolSchema.js'

const name = 'mcp__docs__search'
const deferred = new Set([name])
const tool = {
  name,
  inputSchema: z.object({ terms: z.array(z.string()) }),
  inputJSONSchema: { type: 'object' as const, properties: {} },
}

test('deferred tool placeholders expose a name without a schema', () => {
  expect(createDeferredToolPlaceholder({ name })).toEqual({
    type: 'deferred_tool_placeholder',
    name,
    description: 'Schema is loaded by ToolSearch before invocation.',
    schemaLoaded: false,
  })
})

test('missing definitions follow the sending request across overlapping responses', () => {
  const hidden = {}, loaded = {}
  recordOmittedToolSchemas(hidden, omittedToolSchemas(deferred, [{ name: 'ToolSearch' }]))
  recordOmittedToolSchemas(loaded, omittedToolSchemas(deferred, [{ name: 'ToolSearch' }, { name }]))
  expect(buildSchemaNotSentHint(tool, hidden)).toContain('"terms"')
  expect(buildSchemaNotSentHint(tool, loaded)).toBeNull()
  expect(buildMcpSchemaErrorHint(tool, loaded, [])).toBeNull()
  expect(omittedToolSchemas(deferred, [{ name }]).size).toBe(0)
  expect(omittedToolSchemas(deferred, undefined).size).toBe(0)
})

test('local validation still explains discovery when the Zod schema cannot be converted', () => {
  const response = {}
  recordOmittedToolSchemas(response, deferred)
  const hint = buildSchemaNotSentHint({ ...tool, inputSchema: z.object({ value: z.custom() }) }, response)
  expect(hint).toContain('select:' + name)
  expect(hint).not.toContain('For reference')
})

test('an MCP recovery hint is deduplicated by tool-result suffix within the current history', () => {
  const response = {}
  recordOmittedToolSchemas(response, deferred)
  const first = buildMcpSchemaErrorHint(tool, response, [])
  expect(first).toContain('The input schema is:')
  const result = { type: 'tool_result', content: 'server error' + first }
  const history = [{ type: 'user', message: { content: [result] } }]
  expect(buildMcpSchemaErrorHint(tool, response, history as never)).toBeNull()
  const other = { ...tool, name: 'mcp__docs__other' }
  recordOmittedToolSchemas(response, new Set([other.name]))
  expect(buildMcpSchemaErrorHint(other, response, history as never)).toContain('select:' + other.name)
  recordOmittedToolSchemas(response, deferred)
  expect(buildMcpSchemaErrorHint(tool, response, [
    { type: 'user', message: { content: [{ type: 'text', text: first }] } },
  ] as never)).toBe(first)
})

test('MCP error schema limit is inclusive and measured in UTF-16 code units', () => {
  const response = {}
  recordOmittedToolSchemas(response, deferred)
  const schema = { type: 'object' as const, properties: {}, description: '🌱' }
  schema.description += 'a'.repeat(10_000 - JSON.stringify(schema).length)
  expect(buildMcpSchemaErrorHint({ ...tool, inputJSONSchema: schema }, response, [])).toContain(JSON.stringify(schema))
  schema.description += 'a'
  const hint = buildMcpSchemaErrorHint({ ...tool, inputJSONSchema: schema }, response, [])
  expect(hint).toContain('If the error above is about the input, call ToolSearch')
  expect(hint).not.toContain('description')
})
