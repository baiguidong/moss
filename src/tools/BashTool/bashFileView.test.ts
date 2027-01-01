import { expect, test } from 'bun:test'
import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { getEmptyToolPermissionContext } from '../../Tool.js'
import { createFileStateCacheWithSizeLimit } from '../../utils/fileStateCache.js'
import { FileEditTool } from '../FileEditTool/FileEditTool.js'
import { recordBashFileView } from './BashTool.js'

test('records a cat view so Edit can use it without a separate Read', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'moss-bash-view-'))
  const file = join(directory, 'notes.txt')
  await writeFile(file, 'first\nsecond\n', 'utf8')
  const readFileState = createFileStateCacheWithSizeLimit(10)

  expect(await recordBashFileView(`cat ${file}`, 'trimmed display', { readFileState })).toBe(true)
  expect(readFileState.get(file)).toMatchObject({
    content: 'first\nsecond\n',
  })
  expect(readFileState.get(file)?.contentNotInModelContext).toBeUndefined()

  const validation = await FileEditTool.validateInput!({
    file_path: file,
    old_string: 'second',
    new_string: 'updated',
  }, {
    readFileState,
    getAppState: () => ({ toolPermissionContext: getEmptyToolPermissionContext() }),
  } as never)
  expect(validation.result).toBe(true)
})

test('records sed output as an explicitly limited model view', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'moss-bash-view-'))
  const file = join(directory, 'notes.txt')
  await writeFile(file, 'first\nsecond\n', 'utf8')
  const readFileState = createFileStateCacheWithSizeLimit(10)

  expect(await recordBashFileView(`sed -n '1p' ${file}`, 'first\n', { readFileState })).toBe(true)
  expect(readFileState.get(file)).toMatchObject({
    content: 'first\n',
    contentNotInModelContext: true,
  })

  const validation = await FileEditTool.validateInput!({
    file_path: file,
    old_string: 'first',
    new_string: 'updated',
  }, {
    readFileState,
    getAppState: () => ({ toolPermissionContext: getEmptyToolPermissionContext() }),
  } as never)
  expect(validation.result).toBe(true)
})
