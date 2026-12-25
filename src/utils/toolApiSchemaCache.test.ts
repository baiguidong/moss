import { expect, test } from 'bun:test'
import { getEmptyToolPermissionContext } from '../Tool.js'
import { createSyntheticOutputTool, SyntheticOutputTool } from '../tools/SyntheticOutputTool/SyntheticOutputTool.js'
import { toolToAPISchema } from './api.js'
import { clearToolSchemaCache } from './toolSchemaCache.js'

test('structured output keeps format annotations but checks required fields and types', async () => {
  for (const format of ['email', 'custom-format']) {
    const schema = {
      type: 'object', properties: { value: { type: 'string', format } }, required: ['value'],
    }
    const result = createSyntheticOutputTool(schema)
    if ('error' in result) throw new Error(result.error)
    expect(result.tool.inputJSONSchema).toEqual(schema)
    const call = result.tool.call as (input: Record<string, unknown>) => Promise<unknown>
    expect(await call({ value: 'hello' })).toMatchObject({ structured_output: { value: 'hello' } })
    await expect(call({ value: 1 })).rejects.toThrow('must be string')
    await expect(call({})).rejects.toThrow('required')
  }
})

test('invalid schema roots and constraints cannot create an output tool', () => {
  for (const schema of [null, false, [], { type: 'bogus' }, { unknownKeyword: true }]) {
    expect(createSyntheticOutputTool(schema as Record<string, unknown>)).toHaveProperty('error')
  }
})

test('reuses a serialized schema across turns and distinguishes new schemas with the same tool name', async () => {
  let reads = 0
  function schema(field: string) {
    return {
      type: 'object' as const,
      get properties() {
        reads++
        return { [field]: { type: 'string' } }
      },
    }
  }
  const first = schema('first')
  const second = schema('second')
  const sameContents = schema('first')
  clearToolSchemaCache()
  try {
    for (const [input, expected, count] of [
      [first, first, 1],
      [first, first, 1],
      [second, second, 2],
      [sameContents, first, 3],
      [second, second, 3],
    ] as const) {
      const tool = { ...SyntheticOutputTool, inputJSONSchema: input }
      const rendered = await toolToAPISchema(tool, {
        tools: [tool], agents: [], getToolPermissionContext: async () => getEmptyToolPermissionContext(),
      })
      expect('input_schema' in rendered && rendered.input_schema).toBe(expected)
      expect(reads).toBe(count)
    }
  } finally {
    clearToolSchemaCache()
  }
})
