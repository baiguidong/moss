import { expect, test } from 'bun:test'
import { getEmptyToolPermissionContext } from '../Tool.js'
import { SyntheticOutputTool } from '../tools/SyntheticOutputTool/SyntheticOutputTool.js'
import { toolToAPISchema } from './api.js'
import { clearToolSchemaCache } from './toolSchemaCache.js'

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
