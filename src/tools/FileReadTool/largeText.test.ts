import { afterEach, beforeEach, expect, spyOn, test } from 'bun:test'
import { mkdtemp, rm, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import sharp from 'sharp'
import { getEmptyToolPermissionContext, type ToolUseContext } from '../../Tool.js'
import * as tokenEstimation from '../../services/tokenEstimation.js'
import { createFileStateCacheWithSizeLimit } from '../../utils/fileStateCache.js'
import { extractReadFilesFromMessages } from '../../utils/queryHelpers.js'
import { runWithSessionApiOverrides } from '../../utils/sessionApiOverrides.js'
import { NotebookEditTool } from '../NotebookEditTool/NotebookEditTool.js'
import { FileReadTool, type Input } from './FileReadTool.js'

let dir: string
let path: string
let ctx: ToolUseContext

test('Read suggests format-aware alternatives for binary files and keeps native formats', async () => {
  const context = { ...ctx, getAppState: () => ({ toolPermissionContext: getEmptyToolPermissionContext() }) } as ToolUseContext
  expect(await FileReadTool.validateInput!({ file_path: join(dir, 'data.ZIP') }, context)).toMatchObject({
    result: false, errorCode: 4,
    message: expect.stringContaining('binary .zip file. Use a skill for this file type if one is available, or a shell command or script that can read the format.'),
  })
  for (const ext of ['png', 'pdf', 'svg']) {
    expect(await FileReadTool.validateInput!({ file_path: join(dir, 'data.' + ext) }, context))
      .toMatchObject({ result: true })
  }
})
const originalMacro = Object.getOwnPropertyDescriptor(globalThis, 'MACRO')
const originalSimple = process.env.CLAUDE_CODE_SIMPLE
const read = (args: Partial<Input> = {}, parent?: Parameters<typeof FileReadTool.call>[3]) =>
  FileReadTool.call({ file_path: path, allow_large: true, ...args }, ctx, undefined, parent)
function parentMessage(inputTokens: number) {
  return { type: 'assistant', message: { id: 'test-response', model: 'fixture', content: [], usage: {
    input_tokens: inputTokens, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0,
  } } } as NonNullable<Parameters<typeof FileReadTool.call>[3]>
}

beforeEach(async () => {
  if (!originalMacro) Reflect.set(globalThis, 'MACRO', { VERSION: 'test' })
  process.env.CLAUDE_CODE_SIMPLE = '1'
  dir = await mkdtemp(join(tmpdir(), 'moss-read-'))
  path = join(dir, 'large.txt')
  ctx = { readFileState: createFileStateCacheWithSizeLimit(10), options: { mainLoopModel: 'fixture' },
    abortController: new AbortController(), messages: [],
    getAppState: () => ({ toolPermissionContext: {
      ...getEmptyToolPermissionContext(),
      workingDirectoriesOverride: [dir],
    } }),
  } as unknown as ToolUseContext
})
afterEach(async () => {
  if (!originalMacro) Reflect.deleteProperty(globalThis, 'MACRO')
  if (originalSimple === undefined) delete process.env.CLAUDE_CODE_SIMPLE
  else process.env.CLAUDE_CODE_SIMPLE = originalSimple
  await rm(dir, { recursive: true, force: true })
})

test('each read uses the calling model for its reminder, even if mapped out of order', async () => {
  await writeFile(path, 'example')
  const fromModel = async (model: string) => (await FileReadTool.call(
    { file_path: path },
    { ...ctx, options: { ...ctx.options, mainLoopModel: model }, readFileState: createFileStateCacheWithSizeLimit(10) },
    undefined,
    undefined,
  )).data
  const [opus, sonnet] = await Promise.all([
    fromModel('claude-opus-4-6'),
    fromModel('claude-sonnet-4-6'),
  ])
  expect(FileReadTool.mapToolResultToToolResultBlockParam(sonnet, 'b').content).toContain('Whenever you read')
  expect(FileReadTool.mapToolResultToToolResultBlockParam(opus, 'a').content).not.toContain('Whenever you read')
})

test('default size error, bounded first page, exact continuation, explicit range and EOF', async () => {
  const lines = Array.from({ length: 10_000 }, (_, i) => String(i + 1) + ' alphabet '.repeat(5))
  await writeFile(path, '\uFEFF' + lines.join('\r\n'))
  await expect(read({ allow_large: false })).rejects.toThrow('maximum allowed size')
  const { data } = await read()
  if (data.type !== 'text') throw new Error('expected text')
  const page = data.file
  expect(page.truncatedByTokenCap).toBe(true)
  expect(page.content).toBe(lines.slice(0, page.numLines).join('\n'))
  expect(ctx.readFileState.get(path)?.isPartialView).toBe(true)
  const block = FileReadTool.mapToolResultToToolResultBlockParam(data, 'id')
  expect(block.content).toContain('Read offset ' + (page.numLines + 1))
  expect((await read()).data.type).toBe('text')
  const next = await read({ offset: page.numLines + 1, limit: 2 })
  expect(next.data).toMatchObject({ file: { content: lines.slice(page.numLines, page.numLines + 2).join('\n'), numLines: 2 } })
  expect((await read({ offset: 9999, limit: 8 })).data).toMatchObject({ file: { content: lines.slice(-2).join('\n'), numLines: 2 } })
  await expect(read({ limit: lines.length })).rejects.toThrow('exceeds maximum allowed tokens')
})

for (const allow_large of [false, true]) {
  test(`Read distinguishes an empty file, a selected blank line and EOF (allow_large=${allow_large})`, async () => {
    const emptyWarning = '<system-reminder>Warning: the file exists but the contents are empty.</system-reminder>'
    async function result(bytes: string | Buffer, offset: number, limit?: number) {
      await writeFile(path, bytes)
      ctx.readFileState.clear()
      const { data } = await read({ allow_large, offset, limit })
      return FileReadTool.mapToolResultToToolResultBlockParam(data, 'id').content
    }
    expect(await result('', 1)).toBe(emptyWarning)
    expect(await result('\uFEFF', 1)).toBe(emptyWarning)
    expect(await result('', 2)).toContain('shorter than the provided offset (2). The file has 1 lines.')
    expect(await result('first\r\n', 2)).toBe('2')
    expect(await result('\n', 1, 1)).toBe('1')
    expect(await result('a\n\nb', 2, 1)).toBe('2')
    expect(await result('a', 2)).toContain('shorter than the provided offset (2)')
    const odd = await result(Buffer.from([0xff, 0xfe, 0x41]), 1)
    expect(odd).toContain(emptyWarning)
    expect(odd).toContain('odd number of bytes')
  })
}

test('offset zero selects the first text line and publishes one-based line numbers', async () => {
  await writeFile(path, 'alpha\nbeta\ngamma')
  for (const allow_large of [false, true]) {
    const { data } = await read({ allow_large, offset: 0, limit: 2 })
    expect(data).toMatchObject({ file: { startLine: 1, numLines: 2, totalLines: 3 } })
    expect(FileReadTool.mapToolResultToToolResultBlockParam(data, 'id').content).toMatch(/^1\talpha\n2\tbeta(?:\n|$)/)
  }
})

test('notebook cell ranges keep original IDs, budget only the selected cells and preserve full-read requirements', async () => {
  path = join(dir,'large.ipynb')
  const notebook = (sources: string[]) => JSON.stringify({metadata:{},cells:sources.map(source=>({cell_type:'markdown',source}))})
  await writeFile(path,notebook(['a','b','c','x'.repeat(5000)]))
  ctx.fileReadingLimits = {maxSizeBytes:1000}
  const { data } = await read({offset:2,limit:2})
  expect(data).toMatchObject({type:'notebook',file:{startCell:2,totalCells:4,cells:[{cell_id:'cell-1',source:'b'},{cell_id:'cell-2',source:'c'}]}})
  expect(JSON.stringify(FileReadTool.mapToolResultToToolResultBlockParam(data,'test'))).toContain('cells 2 to 3 of 4')
  expect(ctx.readFileState.get(path)?.isPartialView).toBe(true)
  const edit = (cell_id: string) => NotebookEditTool.validateInput({notebook_path:path,cell_id,edit_mode:'replace',new_source:'updated'},ctx)
  expect((await edit('cell-1')).result).toBe(true)
  expect((await edit('cell-0')).result).toBe(false)
  await expect(read()).rejects.toThrow('It has 4 cells')
  await expect(read({offset:4,limit:1})).rejects.toThrow('maximum allowed size')
  await expect(read({offset:5})).rejects.toThrow('requested 5')
  expect((await read({offset:1,limit:1})).data).toMatchObject({file:{cells:[{cell_id:'cell-0'}]}})
  await writeFile(path,notebook([]))
  expect((await read()).data).toMatchObject({file:{cells:[],totalCells:0}})
})

test('matches the measured first page of the official CLI fixture', async () => {
  const rows = Array.from({ length: 10_000 }, (_, i) => String(i).padStart(6, '0') + ' abcdefghijklmnopqrstuvwxyz')
  await writeFile(path, ['FIRST_SAMPLE_A', ...rows, 'LAST_SAMPLE_B', ''].join('\n'))
  const { data } = await read({}, parentMessage(200))
  expect(data).toMatchObject({ file: { numLines: 1093, totalLines: 10003, truncatedByTokenCap: true } })
  if (data.type !== 'text') throw new Error('expected text')
  expect(data.file.content.length).toBe(37142)
})

test('an oversized file can fit completely, and its opt-in cache cannot satisfy an ordinary read', async () => {
  ctx.fileReadingLimits = { maxSizeBytes: 100 }
  await writeFile(path, 'long text '.repeat(2000))
  expect((await read()).data).toMatchObject({ file: { numLines: 1 } })
  expect((await read()).data).toMatchObject({ type: 'text', file: { content: 'long text '.repeat(2000) } })
  await expect(read({ allow_large: false })).rejects.toThrow('maximum allowed size')
})

test('a repeated range reads current bytes even when length and mtime stay the same', async () => {
  const stamp = new Date(1700000000000)
  for (const content of ['one\nabc', 'two\nxyz']) {
    await writeFile(path, content)
    await utimes(path, stamp, stamp)
    const { data } = await read({ offset: 2, limit: 1, allow_large: false })
    expect(data).toMatchObject({ type: 'text', file: { content: content.slice(4), startLine: 2 } })
  }
})

test('a long first line yields a UTF-8 prefix and identifies the missing part', async () => {
  const line = '😀'.repeat(100_000)
  await writeFile(path, line + '\n末行')
  const { data } = await read()
  if (data.type !== 'text') throw new Error('expected text')
  expect(data.file.truncatedFirstLine).toBe(true)
  expect([...data.file.content].every(char => char === '😀')).toBe(true)
  expect(data.file.content.length).toBeGreaterThan(0)
  expect(FileReadTool.mapToolResultToToolResultBlockParam(data, 'id').content).toContain('prefix')
  expect((await read({ offset: 2 })).data).toMatchObject({ file: { content: '末行' } })
})

test('allow_large uses the configured counter on numbered text and rechecks the range budget', async () => {
  const lines = Array.from({ length: 90 }, (_, i) => 'line ' + i)
  const content = lines.join('\n')
  await writeFile(path, content)
  ctx.fileReadingLimits = { maxTokens: 100, maxSizeBytes: 100 }
  const counter = spyOn(tokenEstimation, 'countTokensWithAPI').mockResolvedValue(60)
  try {
    await runWithSessionApiOverrides({ mossBaseUrl: 'http://127.0.0.1:1' }, async () => {
      expect((await read()).data).toMatchObject({ file: { content, numLines: 90 } })
      expect(counter).toHaveBeenCalledWith(lines.map((line, i) => `${i + 1}\t${line}`).join('\n'), ctx.abortController.signal)
      counter.mockResolvedValue(240)
      expect((await read()).data).toMatchObject({ file: { numLines: 31, truncatedByTokenCap: true } })
      expect(ctx.readFileState.get(path)?.isPartialView).toBe(true)
      await expect(read({ offset: 3 })).rejects.toThrow('exceeds maximum allowed tokens')
      await expect(read({ limit: 85 })).rejects.toThrow('exceeds maximum allowed tokens')
      counter.mockImplementation(async () => {
        ctx.abortController.abort(new Error('stopped during token count'))
        return 10
      })
      ctx.readFileState.clear()
      await expect(read()).rejects.toThrow('stopped during token count')
      expect(ctx.readFileState.get(path)).toBeUndefined()
    })
  } finally {
    counter.mockRestore()
  }
})

test('ordinary ranged reads bound long lines before token counting and can skip them', async () => {
  for (const size of [3_200_001, 11 * 1024 * 1024]) {
    ctx.readFileState.clear()
    await writeFile(path, 'x'.repeat(size) + '\nshort')
    await expect(read({ allow_large: false, limit: 1 })).rejects.toThrow('The requested line range contains over')
    expect(ctx.readFileState.has(path)).toBe(false)
    expect((await read({ allow_large: false, offset: 2, limit: 1 })).data)
      .toMatchObject({ type: 'text', file: { content: 'short', totalLines: 2 } })
  }
})

test('small model windows, current assistant usage and simultaneous large reads share the budget', async () => {
  await writeFile(path, 'x'.repeat(1600))
  await runWithSessionApiOverrides({ declaredContextWindows: { fixture: 4096 } }, async () => {
    const parent = parentMessage(500)
    const reads = await Promise.allSettled([read({ limit: 1 }, parent), read({ limit: 1 }, parent)])
    expect(reads.filter(r => r.status === 'fulfilled')).toHaveLength(1)
    expect(reads.filter(r => r.status === 'rejected')).toHaveLength(1)
    ctx.readFileState.clear()
    await expect(read({}, parentMessage(2000))).rejects.toThrow('Too little context')
  })
})

test('cancellation leaves the file cache empty, notebook limits and PDF page validation still apply', async () => {
  await writeFile(path, 'hello')
  ctx.abortController.abort(new Error('cancel-read'))
  await expect(read()).rejects.toThrow('cancel-read')
  expect(ctx.readFileState.get(path)).toBeUndefined()
  ctx.abortController = new AbortController()
  ctx.fileReadingLimits = { maxSizeBytes: 32 }
  const notebook = join(dir, 'book.ipynb')
  await writeFile(notebook, JSON.stringify({ metadata: {}, cells: [{ cell_type: 'markdown', source: 'x'.repeat(90) }] }))
  await expect(read({ file_path: notebook })).rejects.toThrow('Notebook content')
  const image = join(dir, 'small.png')
  await sharp({ create: { width: 16, height: 16, channels: 3, background: 'red' } }).png().toFile(image)
  expect((await read({ file_path: image })).data.type).toBe('image')
  const validity = await FileReadTool.validateInput({ file_path: join(dir, 'a.pdf'), allow_large: true, pages: '0' }, ctx)
  expect(validity.result).toBe(false)
})

test('resume preserves explicit text ranges without promoting incomplete results', () => {
  const restore = (toolUseResult: unknown, is_error = false) => extractReadFilesFromMessages([
    { type: 'assistant', message: { content: [{ type: 'tool_use', id: 'r', name: 'Read',
      input: { file_path: 'large.txt', offset: 2, limit: 1 } }] } },
    { type: 'user', timestamp: new Date(1234).toISOString(), toolUseResult,
      message: { content: [{ type: 'tool_result', tool_use_id: 'r', content: '2\t  text ', is_error }] } },
  ] as Parameters<typeof extractReadFilesFromMessages>[0], dir).get(path)
  const result = { type: 'text', file: { content: '  text ' } }
  expect(restore(result)).toMatchObject({ content: '  text ', offset: 2, limit: 1, timestamp: 1234 })
  expect(restore(result, true)).toBeUndefined()
  expect(restore(undefined)).toBeUndefined()
  expect(restore({ type: 'notebook', file: result.file })).toBeUndefined()
  expect(restore({ type: 'text', file: { ...result.file, truncatedByTokenCap: true } })).toBeUndefined()
})

test('desktop resume invalidates older reads only after successful mutations', async () => {
  await writeFile(path, 'external change')
  const restore = (name: string, is_error: boolean) => {
    const messages = [
      { type: 'assistant', message: { content: [
        { type: 'tool_use', id: 'r', name: 'Read', input: { file_path: path } },
      ] } },
      { type: 'user', timestamp: new Date(1234).toISOString(),
        toolUseResult: { type: 'text', file: { content: 'seen' } },
        message: { content: [{ type: 'tool_result', tool_use_id: 'r', content: '1\tseen' }] } },
      { type: 'assistant', message: { content: [
        { type: 'tool_use', id: 'w', name, input: { file_path: path, content: '' } },
      ] } },
      { type: 'user', timestamp: new Date(5678).toISOString(),
        message: { content: [{ type: 'tool_result', tool_use_id: 'w', content: 'result', is_error }] } },
    ] as Parameters<typeof extractReadFilesFromMessages>[0]
    return extractReadFilesFromMessages(messages, dir, 10, { confirmedReadsOnly: true }).get(path)
  }
  for (const name of ['Edit', 'Write']) {
    expect(restore(name, false)).toBeUndefined()
    expect(restore(name, true)?.content).toBe('seen')
  }
})

test('resume restores successful whole reads and skips partial or unconfirmed large reads', () => {
  const assistant = { type: 'assistant', message: { content: [{ type: 'tool_use', id: 'id', name: 'Read', input: { file_path: path, allow_large: true } }] } }
  const restore = (toolUseResult: unknown) => extractReadFilesFromMessages([assistant, {
    type: 'user', timestamp: new Date().toISOString(), toolUseResult,
    message: { content: [{ type: 'tool_result', tool_use_id: 'id', content: '1\ttext' }] },
  }] as Parameters<typeof extractReadFilesFromMessages>[0], dir)
  expect(restore({ type: 'text', file: { truncatedByTokenCap: true } }).has(path)).toBe(false)
  expect(restore(undefined).has(path)).toBe(false)
  expect(restore({ type: 'text', file: { content: '  text\n' } }).get(path)?.content).toBe('  text\n')
})
