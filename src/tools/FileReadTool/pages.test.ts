import { expect, test } from 'bun:test'
import { getEmptyToolPermissionContext, type ToolUseContext } from '../../Tool.js'
import { validateRewrittenInput } from '../../services/tools/validateRewrittenInput.js'
import { zodToJsonSchema } from '../../utils/zodToJsonSchema.js'
import { FileReadTool } from './FileReadTool.js'
import { normalizeToolInput } from '../../utils/api.js'
import { extractPDFPages, pdfRenderError } from '../../utils/pdf.js'

test('a cancelled page read stops before inspecting the PDF or starting Poppler', async () => {
  const signal = AbortSignal.abort(new Error('page read cancelled'))
  const result = await extractPDFPages('/missing.pdf', [{ firstPage: 1, lastPage: 1 }], signal)
  expect(result).toEqual({ success: false, error: { reason: 'unknown', message: 'page read cancelled' } })
})

test('Poppler errors display the requested path without classifying its folder names', () => {
  for (const folder of ['password', 'invalid', 'corrupted', 'damaged']) {
    const file = '/' + folder + '/café-报告.pdf'
    const escaped = '/' + folder + '/caf<c3><a9>-<e6><8a><a5><e5><91><8a>.pdf'
    for (const name of [file, escaped]) {
      const error = pdfRenderError("Couldn't open file '" + name + "': Permission denied.", file)
      expect(error.reason).toBe('unknown')
      expect(error.message).toContain(file)
      expect(error.message).toContain('Permission denied')
    }
  }
})

test('the diagnostic outside the file name still determines the cause', () => {
  const file = '/password/invalid.pdf'
  expect(pdfRenderError('Incorrect password: ' + file, file).reason).toBe('password_protected')
  expect(pdfRenderError(file + ': Invalid XRef entry', file).reason).toBe('corrupted')
  expect(pdfRenderError('I/O Error: <c3><a9> <ff> <0a>', file).message).toContain('<c3><a9> <ff> <0a>')
})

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

test('Read drops nonpositive numeric limits before hooks and keeps its public positive-integer schema', async () => {
  const input = { file_path: '/workspace/sample.txt', offset: 2 }
  const context = {
    abortController: new AbortController(),
    getAppState: () => ({ toolPermissionContext: getEmptyToolPermissionContext() }),
  } as unknown as ToolUseContext
  for (const limit of [0, -2, -0.1, '0', ' -03 ', '+000']) {
    const raw = Object.freeze({ ...input, limit })
    expect(FileReadTool.inputSchema.parse(raw)).toStrictEqual(input)
    expect(await validateRewrittenInput(FileReadTool, raw, context)).toStrictEqual(input)
    expect(raw.limit).toBe(limit)
  }
  for (const limit of [2, '2', ' +2 ', '2.0']) {
    expect(FileReadTool.inputSchema.parse({ ...input, limit })).toStrictEqual({ ...input, limit: 2 })
  }
  for (const limit of [-Infinity, 1.5, '0.0', '-2.0', '-1.5', '', false, null, [], '0e1']) {
    expect(FileReadTool.inputSchema.safeParse({ ...input, limit }).success).toBe(false)
  }
  expect(zodToJsonSchema(FileReadTool.inputSchema)).toMatchObject({
    required: ['file_path'], properties: { limit: { type: 'integer', exclusiveMinimum: 0 } },
  })
})

test('Read ignores a model-supplied description without advertising it or accepting other keys', () => {
  for (const description of ['', 'inspect file', 3, null, false, { text: 'note' }]) {
    const raw = Object.freeze({ file_path: 'note.txt', description })
    expect(FileReadTool.inputSchema.parse(raw)).toStrictEqual({ file_path: 'note.txt' })
    expect(raw.description).toEqual(description)
  }
  const bad = FileReadTool.inputSchema.safeParse({ file_path: 'note.txt', description: 1, typo: true })
  expect(bad.success).toBe(false)
  if (!bad.success) expect(bad.error.issues).toMatchObject([{ code: 'unrecognized_keys', keys: ['typo'] }])
  expect(zodToJsonSchema(FileReadTool.inputSchema).properties).not.toHaveProperty('description')
})

test('Read unwraps a single range value before checking bounds and the length alias', () => {
  const file = { file_path: 'note.txt' }
  const parse = (args: Record<string, unknown>) => FileReadTool.inputSchema.parse({ ...file, ...args })
  expect(parse({ offset: [' +2 '], limit: [0], length: ' +3 ' })).toStrictEqual({ ...file, offset: 2, limit: 3 })
  expect(parse({ offset: [-0.5], limit: 1, length: 8 })).toStrictEqual({ ...file, limit: 1 })
  for (const length of [null, {}, [], -1, '1.5']) expect(parse({ length })).toStrictEqual(file)
  for (const args of [{ limit: null, length: 2 }, { length: 1.5 }, { offset: [[2]] }, { limit: [2, 3] }]) {
    expect(() => parse(args)).toThrow()
  }
  const properties = zodToJsonSchema(FileReadTool.inputSchema).properties
  expect(properties).not.toHaveProperty('length')
  expect(properties).toMatchObject({ offset: { type: 'integer', minimum: 0 } })
})

test('Read normalizes only a scalar model offset in history, before range repair', () => {
  const file = { file_path: 'note.txt' }
  const raw = Object.freeze({ ...file, offset: ' -2.0 ', limit: ' +1 ' })
  const normalized = normalizeToolInput(FileReadTool, raw)
  expect(normalized).toStrictEqual({ ...file, offset: -2, limit: ' +1 ' })
  expect(FileReadTool.inputSchema.parse(normalized)).toStrictEqual({ ...file, limit: 1 })
  expect(raw.offset).toBe(' -2.0 ')
  for (const value of [['-2.0'], '2e0', '']) {
    const message = { ...file, offset: value }
    expect(normalizeToolInput(FileReadTool, message)).toBe(message)
    expect(FileReadTool.inputSchema.safeParse(message).success).toBe(false)
  }
})
