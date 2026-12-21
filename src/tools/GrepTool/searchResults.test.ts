import { afterAll, afterEach, expect, test } from 'bun:test'
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { getEmptyToolPermissionContext, type ToolUseContext } from '../../Tool.js'
import { runWithCwdOverride } from '../../utils/cwd.js'
import { createAssistantMessage } from '../../utils/messages.js'
import { hasPermissionsToUseTool } from '../../utils/permissions/permissions.js'
import { ripGrep, RipgrepSearchError } from '../../utils/ripgrep.js'
import { GrepTool } from './GrepTool.js'
import { GlobTool } from '../GlobTool/GlobTool.js'

const roots: string[] = []
const previousSystemRg = process.env.USE_BUILTIN_RIPGREP
process.env.USE_BUILTIN_RIPGREP = 'false'
afterAll(() => {
  if (previousSystemRg === undefined) delete process.env.USE_BUILTIN_RIPGREP
  else process.env.USE_BUILTIN_RIPGREP = previousSystemRg
})
afterEach(async () => {
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true })
})
// This file uses the same real rg adapter as production, not an array fixture.
async function fixture() {
  const root = await mkdtemp(join(tmpdir(), 'moss-search-'))
  roots.push(root)
  await writeFile(join(root, 'a.txt'), 'needle needle\nneedle\n')
  await writeFile(join(root, 'b.txt'), 'needle\n')
  await writeFile(join(root, 'long.txt'), `${'x'.repeat(2000)} needle\n`)
  return root
}
const context = () => ({ abortController: new AbortController(), getAppState: () => ({ toolPermissionContext: getEmptyToolPermissionContext() }) }) as ToolUseContext
async function grep(root: string, input: Record<string, unknown>) {
  return runWithCwdOverride(root, async () => {
    const { data } = await GrepTool.call(GrepTool.inputSchema.parse(input), context())
    return { data, text: GrepTool.mapToolResultToToolResultBlockParam(data, 'search').content as string }
  })
}

test('search path errors are only raised during authorized execution', async () => {
  const root = await fixture()
  const path = join(root, 'not-there')
  const input = { pattern: 'needle', path }
  expect(await GrepTool.validateInput!(input, context())).toEqual({ result: true })
  expect(await GlobTool.validateInput!(input, context())).toEqual({ result: true })
  await expect(grep(root, input)).rejects.toThrow('Path does not exist')
  const glob = (args: typeof input) => GlobTool.call(
    args, context(), hasPermissionsToUseTool, createAssistantMessage({ content: [] }),
  )
  await expect(glob(input)).rejects.toThrow('Directory does not exist')
  const file = { pattern: '*', path: join(root, 'a.txt') }
  expect(await GlobTool.validateInput!(file, context())).toEqual({ result: true })
  await expect(glob(file)).rejects.toThrow('Path is not a directory')
})

test('Grep rejects null bytes before path expansion', async () => {
  for (const field of ['pattern', 'path', 'glob', 'type']) {
    expect(await GrepTool.validateInput!({ pattern: 'x', [field]: 'x\0' }, context()))
      .toMatchObject({ result: false, errorCode: 2, message: expect.stringContaining(`Grep ${field}`) })
  }
})

test('search failure and partial stdout never become a successful empty or partial list', async () => {
  const root = await fixture()
  await expect(ripGrep(['['], root, new AbortController().signal)).rejects.toBeInstanceOf(RipgrepSearchError)
  await expect(grep(root, { pattern: '[' })).rejects.toThrow('did not complete')
  await expect(ripGrep(['needle'], join(root, 'missing'), new AbortController().signal)).rejects.toThrow('did not complete')
  try {
    await ripGrep(['needle', join(root, 'a.txt')], join(root, 'missing'), new AbortController().signal)
    throw new Error('should reject')
  } catch (error) {
    expect(error).toBeInstanceOf(RipgrepSearchError)
    expect((error as RipgrepSearchError).partialResults.length).toBeGreaterThan(0)
  }
  expect(await ripGrep(['not-present'], root, new AbortController().signal)).toEqual([])
  const reason = new Error('cancel-search')
  await expect(ripGrep(['needle'], root, AbortSignal.abort(reason))).rejects.toBe(reason)
})

test('file pagination distinguishes shown, total, zero matches and a page beyond the end', async () => {
  const root = await fixture()
  expect((await grep(root, { pattern: 'needle', head_limit: 1 })).data)
    .toMatchObject({ numFiles: 1, totalFiles: 3, countIsComplete: true, truncated: true })
  const beyond = await grep(root, { pattern: 'needle', offset: 10 })
  expect(beyond.data).toMatchObject({ numFiles: 0, totalFiles: 3 })
  expect(beyond.text).toContain('No results on this page')
  expect(beyond.text).not.toContain('No files found')
  expect((await grep(root, { pattern: 'not-present' })).data).toMatchObject({ numFiles: 0, totalFiles: 0, truncated: false })
  expect(GrepTool.inputSchema.safeParse({ pattern: 'x', offset: -1 }).success).toBe(false)
})

test('line anchors handle Windows and Unix input while explicit carriage returns search raw endings', async () => {
  const root = await fixture()
  await writeFile(join(root, 'unix.fixture'), 'header\nKEY=on\nlast')
  await writeFile(join(root, 'win.fixture'), 'header\r\nKEY=on\r\nlast')
  const input = { pattern: '^KEY=on$', glob: '*.fixture' }
  for (const mode of ['content', 'count', 'files_with_matches']) {
    const { text } = await grep(root, { ...input, output_mode: mode })
    for (const name of ['unix.fixture', 'win.fixture']) {
      const suffix = mode === 'content' ? ':2:KEY=on' : mode === 'count' ? ':1' : ''
      expect(text).toContain(name + suffix)
    }
  }
  for (const pattern of ['\\r$', '\\x0D$', '\\x{D}$', '\r']) {
    const { text } = await grep(root, { ...input, pattern })
    expect(text).toContain('win.fixture')
    expect(text).not.toContain('unix.fixture')
  }
  for (const pattern of ['last$', 'KEY=on\\r?\\nlast']) {
    expect((await grep(root, { ...input, pattern, multiline: true })).data.numFiles).toBe(2)
  }
  expect((await grep(root, { ...input, pattern: 'missing$' })).data.numFiles).toBe(0)
})

test('count mode preserves full totals across pagination and names matching lines vs occurrences', async () => {
  const root = await fixture()
  const lines = await grep(root, { pattern: 'needle', output_mode: 'count', head_limit: 1 })
  expect(lines.data).toMatchObject({ numFiles: 1, totalFiles: 3, totalMatches: 4, countUnit: 'matching_lines' })
  expect(lines.text).toContain('Total: 4 matching lines across 3 files')
  const occurrences = await grep(root, { pattern: 'needle', output_mode: 'count', '-o': true })
  expect(occurrences.data).toMatchObject({ numMatches: 5, totalMatches: 5, countUnit: 'occurrences' })
  // rg omits the filename for a single target unless --with-filename is supplied.
  const single = await grep(root, { pattern: 'needle', path: join(root, 'a.txt'), output_mode: 'count' })
  expect(single.data).toMatchObject({ numFiles: 1, numMatches: 2, totalMatches: 2 })
  expect((await grep(root, { pattern: 'needle\\nneedle', path: join(root, 'a.txt'), output_mode: 'count', multiline: true })).data)
    .toMatchObject({ totalMatches: 1, countUnit: 'occurrences' })
})

test('only-matching retrieves text from long lines, and content totals survive an empty page', async () => {
  const root = await fixture()
  const input = { pattern: 'needle', path: join(root, 'long.txt'), output_mode: 'content' }
  const normal = await grep(root, input)
  expect(normal.data).toMatchObject({ contentTruncated: true, truncated: true })
  const short = await grep(root, { ...input, '-o': true, context: 3 })
  expect(short.data).toMatchObject({ totalLines: 1, numLines: 1, contentTruncated: false })
  expect(short.text).toContain('needle')
  expect(short.text).not.toContain('Omitted')
  const beyond = await grep(root, { ...input, '-o': true, offset: 2 })
  expect(beyond.text).toContain('No results on this page')
  expect(beyond.data).toMatchObject({ totalLines: 1 })
})

test('Grep and Glob explicitly warn about partial rows without claiming complete totals', () => {
  const data = { numFiles: 1, filenames: ['a.txt'], totalFiles: 1, totalMatches: 1, countIsComplete: false }
  const results = [
    GlobTool.mapToolResultToToolResultBlockParam({ ...data, durationMs: 1, truncated: false }, 'test'),
    GrepTool.mapToolResultToToolResultBlockParam({ ...data, mode: 'files_with_matches' }, 'test'),
    GrepTool.mapToolResultToToolResultBlockParam({ ...data, mode: 'content', content: 'a.txt:1:needle', totalLines: 1 }, 'test'),
    GrepTool.mapToolResultToToolResultBlockParam({ ...data, mode: 'count', content: 'a.txt:1', numMatches: 1 }, 'test'),
  ]
  for (const { content } of results) {
    expect(content).toContain('results are incomplete')
    expect(content).toContain('a.txt')
    expect(content).not.toContain('Total:')
    expect(content).not.toContain('of 1')
  }
})

test('Glob reports the complete matching count before applying its display limit', async () => {
  const root = await fixture()
  const { data } = await runWithCwdOverride(root, () => GlobTool.call(
    { pattern: '*.txt' }, { ...context(), globLimits: { maxResults: 1 } },
  ))
  expect(data).toMatchObject({ numFiles: 1, totalMatches: 3, countIsComplete: true, truncated: true })
  expect(GlobTool.mapToolResultToToolResultBlockParam(data, 'glob').content).toContain('Showing 1 of 3')
})

test('search exclusions follow the directory through aliases in both directions', async () => {
  const root = await fixture()
  const dir = join(root, 'real')
  await mkdir(dir)
  await symlink(dir, join(root, 'alias'), 'junction')
  for (const name of ['visible.txt', 'hidden.txt']) {
    await writeFile(join(dir, name), 'needle ' + name)
  }
  for (const [target, denied] of [['real', 'real'], ['alias', 'real'], ['real', 'alias']] as const) {
    const path = join(root, target)
    const toolPermissionContext = {
      ...getEmptyToolPermissionContext(),
      alwaysDenyRules: { session: ['Read(./' + denied + '/hidden.txt)'] },
    }
    const ctx = { ...context(), getAppState: () => ({ toolPermissionContext }) } as ToolUseContext
    await runWithCwdOverride(root, async () => {
      const { data } = await GlobTool.call(
        { pattern: '**/*.txt', path }, ctx, hasPermissionsToUseTool, createAssistantMessage({ content: [] }),
      )
      expect(data.totalMatches).toBe(1)
      expect(data.filenames[0]).toContain('visible.txt')
      for (const mode of ['files_with_matches', 'count', 'content']) {
        const input = GrepTool.inputSchema.parse({ pattern: 'needle', path, output_mode: mode })
        const result = await GrepTool.call(input, ctx, hasPermissionsToUseTool, createAssistantMessage({ content: [] }))
        const text = GrepTool.mapToolResultToToolResultBlockParam(result.data, 'search').content
        expect(text).toContain('visible.txt')
        expect(text).not.toContain('hidden.txt')
      }
    })
  }
})

test('search roots can consume a wildcard directory in a read denial', async () => {
  const root = await fixture()
  const dir = join(root, 'real', 'deep')
  await mkdir(join(dir, 'sub'), { recursive: true })
  await symlink(join(root, 'real'), join(root, 'alias'), 'junction')
  for (const name of ['visible.txt', 'hidden.txt', 'sub/hidden.txt']) {
    await writeFile(join(dir, name), 'needle')
  }
  for (const wildcard of ['*', '**']) {
    const toolPermissionContext = {
      ...getEmptyToolPermissionContext(),
      alwaysDenyRules: { session: ['Read(./real/' + wildcard + '/hidden.txt)'] },
    }
    const ctx = { ...context(), getAppState: () => ({ toolPermissionContext }) } as ToolUseContext
    const { data } = await runWithCwdOverride(root, () =>
      GlobTool.call({ pattern: '**/*.txt', path: join(root, 'alias', 'deep') },
        ctx, hasPermissionsToUseTool, createAssistantMessage({ content: [] })))
    expect(data.totalMatches).toBe(wildcard === '*' ? 2 : 1)
    expect(data.filenames.some((file: string) => file.endsWith('visible.txt'))).toBe(true)
  }
})

test('rooted globs in a subdirectory still respect workspace read exclusions', async () => {
  const root = await fixture()
  const dir = join(root, 'src')
  await mkdir(dir)
  for (const name of ['visible.ts', 'excluded.ts']) await writeFile(join(dir, name), 'needle')
  const toolPermissionContext = {
    ...getEmptyToolPermissionContext(),
    alwaysDenyRules: { session: ['Read(/src/excluded.ts)'] },
  }
  const ctx = { ...context(), getAppState: () => ({ toolPermissionContext }) } as ToolUseContext
  const { data } = await runWithCwdOverride(root, () =>
    GrepTool.call({ pattern: 'needle', path: dir, glob: './*.ts' }, ctx,
      hasPermissionsToUseTool, createAssistantMessage({ content: [] })))
  expect(data.filenames).toEqual([join('src', 'visible.ts')])
})

test('count and content paginate in path order, preserving lines, context and CRLF', async () => {
  const root = await fixture()
  const names = ['z-2.log', 'z-10.log', 'Alpha.log', 'b.log']
  for (const name of names) await writeFile(join(root, name), 'before\r\nneedle\r\n')
  for (const mode of ['count', 'content']) {
    const pages: string[] = []
    for (const offset of [0, 2]) {
      const { data } = await grep(root, { pattern: 'needle', glob: '*.log', output_mode: mode, head_limit: 2, offset })
      pages.push(...data.content!.split('\n'))
    }
    expect(pages).toEqual([...names].sort().map(n => n + (mode === 'count' ? ':1' : ':2:needle')))
  }
  const { data } = await grep(root, { pattern: 'needle', glob: '*.log', output_mode: 'content', '-n': false, '-B': 1 })
  expect(data.content).toBe([...names].sort().map(n => n + '-before\n' + n + ':needle').join('\n--\n'))
  await writeFile(join(root, 'hyphen.log'), '-\nneedle\n')
  const literal = await grep(root, { pattern: 'needle', glob: 'hyphen.log', output_mode: 'content', '-n': false, '-B': 1 })
  expect(literal.data.content).toBe('hyphen.log--\nhyphen.log:needle')
})

test('a late binary notice keeps earlier matches on the same page', async () => {
  const root = await fixture()
  await writeFile(join(root, 'late.data'), 'needle\n' + 'x'.repeat(140000) + '\0needle\n')
  const { data } = await grep(root, { pattern: 'needle', glob: '*.data', output_mode: 'content' })
  expect(data.content).toContain('late.data:1:needle')
  expect(data.content).toContain('late.data:binary file matches')
})

test('zero symmetric context leaves explicit sides active and positive context takes precedence', async () => {
  const root = await fixture()
  await writeFile(join(root, 'ctx.log'), 'before\r\nmatch\r\nafter\r\n')
  const input = { pattern: 'match', glob: 'ctx.log', output_mode: 'content' }
  for (const options of [{ '-C': 0, '-A': 1, '-B': 1 }, { context: 0, '-C': 1, '-A': 0 }]) {
    const { data } = await grep(root, { ...input, ...options })
    expect(data.content).toBe('ctx.log-1-before\nctx.log:2:match\nctx.log-3-after')
  }
})
