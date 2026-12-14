import { expect, test } from 'bun:test'
import { getEmptyToolPermissionContext, type ToolUseContext } from '../../Tool.js'
import { validateRewrittenInput } from '../../services/tools/validateRewrittenInput.js'
import { zodToJsonSchema } from '../../utils/zodToJsonSchema.js'
import { FileReadTool } from './FileReadTool.js'

test('Read omits blank pages from execution input and preserves the original tool call', () => {
  for (const pages of ['', '  ', '\t\n']) {
    const raw = Object.freeze({
      file_path: 'note.md', offset: 1, limit: 30, pages,
    })
    const parsed = FileReadTool.inputSchema.parse(raw)
    expect(parsed).toStrictEqual({ file_path: 'note.md', offset: 1, limit: 30 })
    expect(raw.pages).toBe(pages)
  }
})

test('Read preserves nonblank page strings and advertises an optional string', () => {
  const schema = FileReadTool.inputSchema
  const input = { file_path: 'sample.pdf' }
  expect(schema.parse(input)).toStrictEqual(input)
  expect(zodToJsonSchema(schema)).toMatchObject({
    required: ['file_path'],
    properties: { pages: { type: 'string' } },
  })
  for (const pages of [' 1 ', '2-4', 'abc']) {
    expect(schema.parse({ ...input, pages }).pages).toBe(pages)
  }
  for (const pages of [null, 1]) {
    expect(schema.safeParse({ ...input, pages }).success).toBe(false)
  }
})

test('hook rewrites use the same normalization and still reject malformed and oversized ranges', async () => {
  const context = {
    abortController: new AbortController(),
    getAppState: () => ({
      toolPermissionContext: getEmptyToolPermissionContext(),
    }),
  } as unknown as ToolUseContext
  const input = { file_path: '/workspace/sample.pdf' }
  const rewrite = (pages: string) =>
    validateRewrittenInput(FileReadTool, { ...input, pages }, context)
  expect(await rewrite(' ')).toStrictEqual(input)
  expect(await rewrite(' 1 ')).toStrictEqual({ ...input, pages: ' 1 ' })
  await expect(rewrite('abc')).rejects.toThrow('Invalid pages parameter')
  await expect(rewrite('1-21')).rejects.toThrow('exceeds maximum')
})

test('PDF lists preserve ascending ranges and count all selected pages against the limit', async () => {
  const input = { file_path: '/workspace/report.pdf' }
  const context = {
    abortController: new AbortController(),
    getAppState: () => ({ toolPermissionContext: getEmptyToolPermissionContext() }),
  } as unknown as ToolUseContext
  for (const pages of ['1,3', ' 01 , 3 - 4 ', '1-10,12-21']) {
    expect((await validateRewrittenInput(FileReadTool, { ...input, pages }, context)).pages).toBe(pages)
  }
  for (const pages of ['3,1', '1,,3', '1a', '1-2,2-3', '0', '1-10,12-22', '2-']) {
    await expect(validateRewrittenInput(FileReadTool, { ...input, pages }, context)).rejects.toThrow()
  }
})
