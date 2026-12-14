import { expect, spyOn, test } from 'bun:test'
import { mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync, truncateSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { writeTextContent } from './file.js'
import { getFsImplementation } from './fsOperations.js'

test('failed publication only falls back for supported rename errors', () => {
  const directory = mkdtempSync(join(tmpdir(), 'moss-rename-'))
  const path = join(directory, 'file')
  try {
    for (const code of ['EIO', 'ENOSPC', 'EACCES', 'EROFS', 'ENOENT', 'EFBIG', 'EDQUOT']) {
      writeFileSync(path, 'original')
      const failure = Object.assign(new Error(code), { code })
      using rename = spyOn(getFsImplementation(), 'renameSync').mockImplementation(() => {
        throw failure
      })
      expect(() => writeTextContent(path, 'changed', 'utf8', 'LF')).toThrow(failure)
      expect(readFileSync(path, 'utf8')).toBe('original')
      expect(readdirSync(directory)).toEqual(['file'])
    }
    for (const code of ['EBUSY', 'EPERM', 'EEXIST', 'EXDEV']) {
      using rename = spyOn(getFsImplementation(), 'renameSync').mockImplementation(() => {
        throw Object.assign(new Error(code), { code })
      })
      writeTextContent(path, code, 'utf8', 'LF')
      expect(readFileSync(path, 'utf8')).toBe(code)
      expect(readdirSync(directory)).toEqual(['file'])
    }
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
})

test('text writes verify published byte length after encoding and line-ending conversion', () => {
  const directory = mkdtempSync(join(tmpdir(), 'moss-save-size-'))
  const path = join(directory, 'sample.txt')
  try {
    const text = '\uFEFF第一行\r\n🙂\n'
    const expected = Buffer.from('\uFEFF第一行\r\n🙂\r\n', 'utf16le')
    const timestamp = writeTextContent(path, text, 'utf16le', 'CRLF')
    expect(readFileSync(path)).toEqual(expected)
    const publishedTimestamp = Math.floor(statSync(path).mtimeMs)

    for (const size of [0, expected.length - 2]) {
      using rename = spyOn(getFsImplementation(), 'renameSync').mockImplementation((from, to) => {
        renameSync(from, to)
        truncateSync(to, size)
      })
      expect(() => writeTextContent(path, text, 'utf16le', 'CRLF'))
        .toThrow(`is ${size} bytes on disk, expected ${expected.length}`)
    }
    expect(timestamp).toBe(publishedTimestamp)
    writeTextContent(path, '', 'utf8', 'LF')
    expect(readFileSync(path).byteLength).toBe(0)
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
})
