import { expect, test } from 'bun:test'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { getEmptyToolPermissionContext, type ToolUseContext } from '../../Tool.js'
import { createAssistantMessage } from '../../utils/messages.js'
import { getFileModificationTime } from '../../utils/file.js'
import { hasPermissionsToUseTool } from '../../utils/permissions/permissions.js'
import { FileWriteTool } from './FileWriteTool.js'
import { parseFrontmatter } from '../../utils/frontmatterParser.js'
import { getAutoMemPath } from '../../memdir/paths.js'

test('memory descriptions keep inline hashes without changing the body or line endings', async () => {
  const root = await mkdtemp(join(tmpdir(), 'moss-memory-write-'))
  const old = process.env.CLAUDE_COWORK_MEMORY_PATH_OVERRIDE
  try {
    process.env.CLAUDE_COWORK_MEMORY_PATH_OVERRIDE = root
    getAutoMemPath.cache.clear?.()
    const file = join(root, 'issue.md')
    const content = '---\r\n# description: Issue #42 summary\r\ndescription: Issue #42 summary\r\n---\r\nBody #42\r\n'
    const context = { readFileState: new Map() } as unknown as ToolUseContext
    await FileWriteTool.call({ file_path: file, content }, context, hasPermissionsToUseTool, createAssistantMessage({ content: 'write' }))
    const saved = await readFile(file, 'utf8')
    expect(parseFrontmatter(saved).frontmatter.description).toBe('Issue #42 summary')
    expect(saved).toBe(content.replace('\ndescription: Issue #42 summary', '\ndescription: "Issue #42 summary"'))
    expect(context.readFileState.get(file)?.content).toBe(saved)
  } finally {
    if (old === undefined) delete process.env.CLAUDE_COWORK_MEMORY_PATH_OVERRIDE
    else process.env.CLAUDE_COWORK_MEMORY_PATH_OVERRIDE = old
    getAutoMemPath.cache.clear?.()
    await rm(root, { recursive: true, force: true })
  }
})

test('whole-file replacement preserves the original BOM once, unless the replacement is empty', async () => {
  const root = await mkdtemp(join(tmpdir(), 'moss-write-bom-'))
  const file = join(root, 'file.txt')
  try {
    for (const encoding of ['utf8', 'utf16le'] as const) {
      for (const content of ['new\r\n', '\uFEFFnew\r\n', '']) {
        const original = '\uFEFFold\r\n'
        await writeFile(file, original, encoding)
        const context = { readFileState: new Map([[file, {
          content: original, timestamp: getFileModificationTime(file),
        }]]) } as unknown as ToolUseContext
        await FileWriteTool.call({ file_path: file, content }, context, hasPermissionsToUseTool, createAssistantMessage({ content: 'write' }))
        expect(await readFile(file)).toEqual(Buffer.from(content ? '\uFEFFnew\r\n' : '', encoding))
      }
    }
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('Write identifies a directory before the read-before-write check', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'moss-write-dir-'))
  try {
    const context = {
      readFileState: new Map(),
      getAppState: () => ({ toolPermissionContext: getEmptyToolPermissionContext() }),
    } as unknown as ToolUseContext
    const validate = (file_path: string) => FileWriteTool.validateInput?.({ file_path, content: 'test' }, context)
    expect(await validate(dir)).toMatchObject({ result: false, errorCode: 17, message: `${dir} is a directory, not a file. To create a file inside it, include the file name in file_path.` })
    const child = join(dir, 'file.txt')
    expect(await validate(child)).toMatchObject({ result: true })
    await writeFile(child, 'initial')
    expect(await validate(child)).toMatchObject({ result: false, errorCode: 2 })
    expect(await readFile(child, 'utf8')).toBe('initial')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
