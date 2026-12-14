import { expect, test } from 'bun:test'
import type { ToolUseContext } from '../../Tool.js'
import { validateRewrittenInput } from '../../services/tools/validateRewrittenInput.js'
import { normalizeToolInput } from '../../utils/api.js'
import { zodToJsonSchema } from '../../utils/zodToJsonSchema.js'
import { BashTool } from './BashTool.js'

const command = 'echo hello'
const schema = BashTool.inputSchema

test('Bash normalizes its description alias without changing the original tool call', () => {
  for (const alias of ['Print a greeting', '']) {
    const raw = Object.freeze({ command, command_description: alias })
    expect(schema.parse(raw)).toStrictEqual({ command, description: alias })
    expect(normalizeToolInput(BashTool, raw)).toBe(raw)
    expect(raw).toStrictEqual({ command, command_description: alias })
  }
  for (const alias of [null, 42]) {
    expect(schema.parse({ command, command_description: alias })).toStrictEqual({ command })
  }
})

test('an explicit Bash description takes precedence and keeps its type check', () => {
  for (const description of ['original', '']) {
    expect(schema.parse({ command, description, command_description: 'alias' }))
      .toStrictEqual({ command, description })
  }
  for (const description of [null, 123]) {
    expect(schema.safeParse({ command, description, command_description: 'alias' }).success).toBe(false)
  }
})

test('Bash advertises its canonical schema and validates rewritten arguments', async () => {
  const json = zodToJsonSchema(schema)
  expect(json).toMatchObject({
    required: ['command'], additionalProperties: false, properties: { description: { type: 'string' } },
  })
  expect(json.properties).not.toHaveProperty('command_description')
  expect(json.properties).not.toHaveProperty('_simulatedSedEdit')
  const args = { command, command_description: 'Explain' }
  for (const extra of [{ other: true }, { _simulatedSedEdit: {} }]) {
    expect(schema.safeParse({ ...args, ...extra }).success).toBe(false)
  }
  const context = { abortController: new AbortController() } as ToolUseContext
  expect(await validateRewrittenInput(BashTool, args, context)).toStrictEqual({ command, description: 'Explain' })
  await expect(validateRewrittenInput(BashTool, { ...args, other: 42 }, context)).rejects.toThrow()
})
