import { afterEach, expect, spyOn, test } from 'bun:test'
import * as fs from 'fs'
import * as fsp from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { getFsImplementation, MAX_UNSIZED_FILE_BYTES } from './fsOperations.js'

const roots: string[] = []
afterEach(async () => {
  for (const root of roots.splice(0)) await fsp.rm(root, { recursive: true, force: true })
})
async function fixture(content: string) {
  const root = await fsp.mkdtemp(join(tmpdir(), 'moss-byte-read-'))
  roots.push(root)
  const file = join(root, 'file')
  await fsp.writeFile(file, content)
  return { root, file }
}

test('bounded byte reads accept the exact limit and reject overflow instead of returning a prefix', async () => {
  const { file } = await fixture('12345')
  expect(await getFsImplementation().readFileBytes(file, 5)).toEqual(Buffer.from('12345'))
  await expect(getFsImplementation().readFileBytes(file, 4)).rejects.toThrow('maximum read size')
  await expect(getFsImplementation().readFileBytes(file, -1)).rejects.toThrow('Invalid file byte limit')
  const empty = await fixture('')
  expect(await getFsImplementation().readFileBytes(empty.file, 0)).toEqual(Buffer.alloc(0))
})

test('sync settings reads enforce both the reported and actual byte limit', async () => {
  const { file } = await fixture('{}')
  const read = (maxBytes: number) => getFsImplementation().readFileBytesSync(file, {
    regularFileOnly: true, maxBytes,
  })
  expect(read(2)).toEqual(Buffer.from('{}'))
  expect(() => read(1)).toThrow('File exceeds maxBytes limit')
  const stat = fs.fstatSync
  const mock = spyOn(fs, 'fstatSync').mockImplementation(((fd: number) => {
    const info = stat(fd)
    fs.appendFileSync(file, ' ')
    return info
  }) as typeof fs.fstatSync)
  try {
    expect(() => read(2)).toThrow('File exceeds maxBytes limit')
  } finally {
    mock.mockRestore()
  }
})

test('reads are bounded even when the file grows after fstat', async () => {
  const { file } = await fixture('a')
  const originalOpen = fsp.open
  const mockedOpen = spyOn(fsp, 'open').mockImplementation(async (...args: Parameters<typeof fsp.open>) => {
    const handle = await originalOpen(...args)
    const stat = handle.stat.bind(handle)
    handle.stat = (async () => {
      const value = await stat()
      await fsp.appendFile(file, 'bcdefghijkl')
      return value
    }) as typeof handle.stat
    return handle
  })
  try {
    await expect(getFsImplementation().readFileBytes(file, 4)).rejects.toThrow('maximum read size')
  } finally {
    mockedOpen.mockRestore()
  }
})

test('rejects directories, missing files and cancelled reads', async () => {
  const { root, file } = await fixture('data')
  await expect(getFsImplementation().readFileBytes(root, 10)).rejects.toThrow()
  await expect(getFsImplementation().readFileBytes(join(root, 'missing'), 10)).rejects.toThrow()
  const stop = new Error('stopped')
  await expect(getFsImplementation().readFileBytes(file, 10, AbortSignal.abort(stop))).rejects.toBe(stop)
})

test('sync and async edit reads bound data from files reporting size zero', async () => {
  const { file } = await fixture('')
  await fsp.writeFile(file, Buffer.alloc(MAX_UNSIZED_FILE_BYTES, 97))
  const originalStat = fs.fstatSync
  const originalOpen = fsp.open
  const sync = spyOn(fs, 'fstatSync').mockImplementation(((fd: number) => {
    const stats = originalStat(fd)
    stats.size = 0
    return stats
  }) as typeof fs.fstatSync)
  const asyncOpen = spyOn(fsp, 'open').mockImplementation(async (...args: Parameters<typeof fsp.open>) => {
    const handle = await originalOpen(...args)
    const stat = handle.stat.bind(handle)
    handle.stat = (async () => {
      const stats = await stat()
      stats.size = 0
      return stats
    }) as typeof handle.stat
    return handle
  })
  try {
    const api = getFsImplementation()
    const read = () => api.readFileBytes(file, 2 * MAX_UNSIZED_FILE_BYTES, undefined, { limitUnsized: true })
    const readSync = () => api.readFileBytesSync(file, { regularFileOnly: true })
    expect(readSync().length).toBe(MAX_UNSIZED_FILE_BYTES)
    expect((await read()).length).toBe(MAX_UNSIZED_FILE_BYTES)
    await fsp.appendFile(file, 'b')
    expect(readSync).toThrow('File exceeds maxBytes limit')
    await expect(read()).rejects.toMatchObject({ code: 'ERR_FILE_TOO_LARGE', maxBytes: MAX_UNSIZED_FILE_BYTES })
  } finally {
    sync.mockRestore()
    asyncOpen.mockRestore()
  }
})

test.skipIf(process.platform === 'win32')('a FIFO does not block the bounded read before its type is checked', async () => {
  const { root } = await fixture('')
  const fifo = join(root, 'pipe')
  const child = Bun.spawn(['mkfifo', fifo], { stdout: 'ignore', stderr: 'pipe' })
  expect(await child.exited).toBe(0)
  expect(() => getFsImplementation().readFileBytesSync(fifo, {
    regularFileOnly: true, maxBytes: 10,
  })).toThrow('Not a regular file')
  await expect(getFsImplementation().readFileBytes(fifo, 10)).rejects.toThrow('non-regular file')
}, 2000)
