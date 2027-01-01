import { afterEach, beforeEach, expect, spyOn, test } from 'bun:test'
import { execFileSync } from 'node:child_process'
import { mkdtemp, rm, utimes, writeFile } from 'node:fs/promises'
import { symlinkSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import sharp from 'sharp'
import { getEmptyToolPermissionContext, type ToolUseContext } from '../Tool.js'
import { FileReadTool, registerFileReadListener } from '../tools/FileReadTool/FileReadTool.js'
import { FileWriteTool } from '../tools/FileWriteTool/FileWriteTool.js'
import * as tokenEstimation from '../services/tokenEstimation.js'
import { createAttachmentMessage, generateFileAttachment, getChangedFiles } from './attachments.js'
import { cleanMessagesForLogging } from './sessionStorage.js'
import { getFileModificationTime } from './file.js'
import { createFileStateCacheWithSizeLimit } from './fileStateCache.js'
import { getFsImplementation, setFsImplementation } from './fsOperations.js'
import { FileTooLargeError } from './readFileInRange.js'

const initial = 'one\ntwo\nthree\nfour\nold owner\nsix'
let directory: string
let file: string
let context: ToolUseContext
let permissions = getEmptyToolPermissionContext()
let version: number
const originalMacro = Object.getOwnPropertyDescriptor(globalThis, 'MACRO')
const originalSimple = process.env.CLAUDE_CODE_SIMPLE

async function save(content: string) {
  await writeFile(file, content)
  // Distinct disk timestamps even on filesystems with coarse precision.
  version += 2
  await utimes(file, version, version)
}

function mention(offset?: number, limit?: number) {
  return generateFileAttachment(file, context, 'mention_success', 'mention_error', 'at-mention', { offset, limit })
}

function recordWrite() {
  context.readFileState.set(file, {
    content: initial, timestamp: getFileModificationTime(file), offset: undefined, limit: undefined,
  })
}

beforeEach(async () => {
  if (!originalMacro) Reflect.set(globalThis, 'MACRO', { VERSION: 'test' })
  process.env.CLAUDE_CODE_SIMPLE = '1'
  directory = await mkdtemp(join(tmpdir(), 'moss-file-mentions-'))
  file = join(directory, 'draft.txt')
  version = 1700000000
  permissions = getEmptyToolPermissionContext()
  context = {
    readFileState: createFileStateCacheWithSizeLimit(10),
    abortController: new AbortController(),
    getAppState: () => ({ toolPermissionContext: permissions }),
    options: { mainLoopModel: 'fixture' },
  } as unknown as ToolUseContext
  await save(initial)
})

afterEach(async () => {
  await rm(directory, { recursive: true, force: true })
  if (!originalMacro) Reflect.deleteProperty(globalThis, 'MACRO')
  if (originalSimple === undefined) delete process.env.CLAUDE_CODE_SIMPLE
  else process.env.CLAUDE_CODE_SIMPLE = originalSimple
})

test('history retains only the text selected by the user, not automatic compact reads', async () => {
  const selected = await mention(2, 1)
  if (selected?.type !== 'file') throw new Error('Missing text mention')
  const snapshot = createAttachmentMessage(selected)
  const history = cleanMessagesForLogging([snapshot])
  expect(history).toEqual([snapshot])
  expect(JSON.stringify(history)).toContain('two')
  expect(JSON.stringify(history)).not.toContain('old owner')
  context.readFileState.clear()
  const compact = await generateFileAttachment(file, context, 'read', 'error', 'compact')
  if (compact?.type !== 'file') throw new Error('Missing compact read')
  expect(cleanMessagesForLogging([createAttachmentMessage(compact)])).toEqual([])
})

test('history restores explicit image mentions without persisting automatic image reads', async () => {
  const path = join(directory, 'selected.png')
  const png = await sharp({ create: { width: 8, height: 8, channels: 3, background: 'red' } }).png().toBuffer()
  const selected = {
    type: 'file', source: 'at-mention', filename: path, displayPath: 'selected.png',
    content: {
      type: 'image',
      file: { type: 'image/png', base64: png.toString('base64'), originalSize: png.length },
    },
  } as const
  const snapshot = createAttachmentMessage(selected)
  expect(cleanMessagesForLogging([snapshot])).toEqual([snapshot])
  const automatic = createAttachmentMessage({ ...selected, source: undefined })
  expect(cleanMessagesForLogging([automatic])).toEqual([])
})

test('history retains the directory listing without consulting the directory again', async () => {
  const listing = createAttachmentMessage({
    type: 'directory', path: directory, displayPath: '.', content: 'draft.txt',
  })
  await rm(file)
  expect(cleanMessagesForLogging([listing])).toEqual([listing])
})

test('ranged mentions and successive external saves each deliver the selected lines and one change reminder', async () => {
  recordWrite()
  for (const owner of ['first owner', 'second owner']) {
    await save(initial.replace('old owner', owner))
    const [second, third] = await Promise.all([mention(2, 1), mention(3, 1)])
    expect(second).toMatchObject({ type: 'file', content: { file: { startLine: 2, content: 'two' } } })
    expect(third).toMatchObject({ type: 'file', content: { file: { startLine: 3, content: 'three' } } })
    expect(await getChangedFiles(context)).toMatchObject([
      { type: 'edited_text_file', filename: file, snippet: expect.stringContaining(owner) },
    ])
    expect(await getChangedFiles(context)).toEqual([])
  }
})

for (const timing of ['before stat', 'after stat']) {
  test.skipIf(process.platform === 'win32')(`a pipe substituted ${timing} does not consume the edited file snapshot`, async () => {
    recordWrite()
    await save('intermediate')
    const fs = getFsImplementation()
    const readBytes = fs.readFileBytes.bind(fs)
    const reads = spyOn(fs, 'readFileBytes')
    async function replace() {
      await rm(file)
      execFileSync('mkfifo', [file])
    }
    try {
      if (timing === 'before stat') await replace()
      else reads.mockImplementationOnce(async (...args) => {
        await replace()
        return readBytes(...args)
      })
      expect(await getChangedFiles(context)).toEqual([])
      expect(reads).toHaveBeenCalledTimes(timing === 'before stat' ? 0 : 1)
      expect(context.readFileState.get(file)?.content).toBe(initial)
    } finally {
      reads.mockRestore()
    }
    await rm(file)
    await save(initial.replace('old owner', 'restored owner'))
    expect(await getChangedFiles(context)).toMatchObject([
      { type: 'edited_text_file', snippet: expect.stringContaining('restored owner') },
    ])
    expect(await getChangedFiles(context)).toEqual([])
  })
}

test('unchanged files, whole-file mentions and edits without a mention', async () => {
  recordWrite()
  expect((await mention(2, 1))?.type).toBe('already_read_file')
  expect(await getChangedFiles(context)).toEqual([])
  await save(initial.replace('old owner', 'new owner'))
  expect(await mention()).toMatchObject({ type: 'file', content: { file: { content: expect.stringContaining('new owner') } } })
  expect(await getChangedFiles(context)).toEqual([])
  await save(initial.replace('old owner', 'another owner'))
  expect(await getChangedFiles(context)).toMatchObject([{ type: 'edited_text_file', snippet: expect.stringContaining('another owner') }])
})

test('mentions after a partial read attach the requested lines or the full file', async () => {
  expect((await mention(2, 1))?.type).toBe('file')
  expect(await mention(2, 1)).toMatchObject({ type: 'file', content: { file: { content: 'two' } } })
  expect(await mention(3, 1)).toMatchObject({ type: 'file', content: { file: { content: 'three' } } })
  expect(await mention()).toMatchObject({ type: 'file', content: { file: { content: initial } } })
  expect((await mention())?.type).toBe('already_read_file')
})

test('only a range reaching EOF before its limit can suppress another mention', async () => {
  for (const limit of [5, 6, 7]) {
    context.readFileState.clear()
    expect((await mention(1, limit))?.type).toBe('file')
    expect((await mention())?.type).toBe(limit > 6 ? 'already_read_file' : 'file')
  }
})

test('a first ranged mention discloses only the selection', async () => {
  expect(await mention(2, 1)).toMatchObject({ type: 'file', content: { file: { content: 'two' } } })
  await save(initial.replace('old owner', 'private edit'))
  expect(await getChangedFiles(context)).toEqual([])
  expect(context.readFileState.get(file)?.content).toBe('two')
})

test('denied reads neither attach the range nor disclose external edits', async () => {
  recordWrite()
  await save(initial.replace('old owner', 'private edit'))
  permissions = { ...permissions, alwaysDenyRules: { session: ['Read(//**/draft.txt)'] } }
  expect(await mention(2, 1)).toBeNull()
  expect(await getChangedFiles(context)).toEqual([])
  expect(context.readFileState.get(file)?.content).toBe(initial)
})

test('if a full reread exceeds its budget, a range cannot make an old whole-file write current', async () => {
  recordWrite()
  await save(initial + '\n' + 'more content'.repeat(50))
  context.fileReadingLimits = { maxSizeBytes: 64 }
  expect(await mention(2, 1)).toMatchObject({ type: 'file', content: { file: { content: 'two' } } })
  expect(await getChangedFiles(context)).toEqual([])
  expect(await FileWriteTool.validateInput({ file_path: file, content: initial }, context)).toMatchObject({ result: false, errorCode: 3 })
})

test('the truncated attachment retry stays inside the requested range', async () => {
  recordWrite()
  await save(initial.replace('old owner', 'new owner'))
  const read = spyOn(FileReadTool, 'call').mockRejectedValueOnce(new FileTooLargeError(100, 64))
  try {
    expect(await mention(2, 1)).toMatchObject({ type: 'file', truncated: true, content: { file: { content: 'two' } } })
    expect(await getChangedFiles(context)).toMatchObject([{ type: 'edited_text_file', snippet: expect.stringContaining('new owner') }])
  } finally {
    read.mockRestore()
  }
})

test('finishing an attachment read cannot restore a discarded session baseline', async () => {
  recordWrite()
  await save(initial.replace('old owner', 'new owner'))
  const unsubscribe = registerFileReadListener(path => {
    if (path === file) context.readFileState.clear()
  })
  try {
    expect((await mention())?.type).toBe('file')
    expect(context.readFileState.has(file)).toBe(false)
  } finally {
    unsubscribe()
  }
})

test('changed image attachments reject a link replaced after the first stable read', async () => {
  const outside = await mkdtemp(join(tmpdir(), 'moss-file-mentions-outside-'))
  const safe = join(directory, 'safe.png')
  const link = join(directory, 'watched.png')
  const unsafe = join(outside, 'outside.png')
  const original = getFsImplementation()
  try {
    const green = await sharp({ create: { width: 3, height: 3, channels: 3, background: { r: 0, g: 220, b: 0 } } }).png().toBuffer()
    const red = await sharp({ create: { width: 3, height: 3, channels: 3, background: { r: 220, g: 0, b: 0 } } }).png().toBuffer()
    await writeFile(safe, green)
    await writeFile(unsafe, red)
    symlinkSync(safe, link)
    permissions = { ...permissions, workingDirectoriesOverride: [directory] }
    context.readFileState.set(link, {
      content: 'previous image',
      timestamp: 0,
      offset: undefined,
      limit: undefined,
    })

    let replaced = false
    const realpath = original.realpathSync
    const reads = [] as string[]
    setFsImplementation({
      ...original,
      realpathSync(filePath) {
        const resolved = realpath.call(original, filePath)
        if (filePath === link && !replaced) {
          replaced = true
          unlinkSync(link)
          symlinkSync(unsafe, link)
        }
        return resolved
      },
      async readFileBytes(filePath, ...args) {
        reads.push(filePath)
        return original.readFileBytes(filePath, ...args)
      },
    })

    expect(await getChangedFiles(context)).toEqual([])
    expect(reads).toContain(original.realpathSync(safe))
    expect(reads).not.toContain(original.realpathSync(unsafe))
  } finally {
    setFsImplementation(original)
    await rm(outside, { recursive: true, force: true })
  }
})

test('oversized text mentions carry the size without marking the file read', async () => {
  const bytes = 310_000
  await save('a'.repeat(bytes))
  expect(await mention()).toMatchObject({
    type: 'at_mention_reference', unread: 'too_large', mentions: [file], fileSize: bytes,
  })
  expect(context.readFileState.has(file)).toBe(false)
  permissions = { ...permissions, alwaysDenyRules: { session: ['Read(//**/draft.txt)'] } }
  expect(await mention()).toBeNull()
  for (const name of ['archive.whl', 'notebook.IPYNB', 'photo.png', 'LICENSE']) {
    file = join(directory, name)
    await save('a'.repeat(bytes))
    expect(await mention()).toBeNull()
  }
})

test('an unpublished first page cannot make the next file mention appear already read', async () => {
  using counter = spyOn(tokenEstimation, 'countTokensWithAPI').mockResolvedValue(null)
  const content = 'first page\n'.repeat(300)
  await save(content)
  context.fileReadingLimits = { maxTokens: 4 }
  for (let attempt = 0; attempt < 2; attempt++) {
    expect(await mention()).toMatchObject({
      type: 'at_mention_reference', unread: 'too_large', fileSize: Buffer.byteLength(content),
    })
    expect(context.readFileState.has(file)).toBe(false)
  }
  expect(await mention(3, 1)).toMatchObject({ type: 'file', content: { file: { content: 'first page' } } })
})

test('a failed bounded retry only reports size for a size or token error', async () => {
  const failure = spyOn(FileReadTool, 'call')
    .mockRejectedValueOnce(new FileTooLargeError(100, 64))
    .mockRejectedValueOnce(new Error('unavailable'))
  try {
    expect(await mention()).toBeNull()
  } finally {
    failure.mockRestore()
  }
})
