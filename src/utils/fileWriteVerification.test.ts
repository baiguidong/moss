import { expect, spyOn, test } from 'bun:test'
import fs, {
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  truncateSync,
  writeFileSync,
  writeSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { writeTextContent } from './file.js'
import { getFsImplementation } from './fsOperations.js'

test('interrupted in-place saves recover original bytes and preserve concurrent edits', () => {
  const directory = mkdtempSync(join(tmpdir(), 'moss-save-recovery-'))
  const path = join(directory, 'target')
  const original = Buffer.from('original text', 'utf16le')
  const intended = 'a longer replacement'
  const busy = Object.assign(new Error('busy'), { code: 'EBUSY' })
  const failure = Object.assign(new Error('short write'), { code: 'EIO' })
  const realWrite = fs.writeFileSync
  try {
    using rename = spyOn(getFsImplementation(), 'renameSync').mockImplementation(() => {
      throw busy
    })
    for (const scenario of ['new', 'new-replaced', 'existing', 'overwritten', 'replaced']) {
      if (!scenario.startsWith('new')) realWrite(path, original)
      using write = spyOn(fs, 'writeFileSync').mockImplementation((to, data, options) => {
        if (typeof to !== 'number' || !Buffer.isBuffer(data)) {
          return realWrite(to, data, options)
        }
        writeSync(to, data.subarray(0, 7))
        if (scenario === 'overwritten') realWrite(path, 'concurrent')
        if (scenario.endsWith('replaced')) {
          realWrite(path + '.other', 'concurrent')
          // Windows refuses to replace an open file directly. Move it aside
          // first so recovery still observes a different file at the old path.
          if (process.platform === 'win32') renameSync(path, path + '.old')
          renameSync(path + '.other', path)
        }
        throw failure
      })
      const save = () => writeTextContent(path, intended, 'utf16le', 'LF')
      if (scenario === 'new' || scenario === 'existing') {
        expect(save).toThrow(failure)
        expect(readdirSync(directory)).toEqual(scenario === 'new' ? [] : ['target'])
        if (scenario === 'existing') expect(readFileSync(path)).toEqual(original)
      } else {
        expect(save).toThrow('The new content was preserved at')
        expect(readFileSync(path, 'utf8')).toBe('concurrent')
        const files = readdirSync(directory).filter(name => name.startsWith('target.tmp.'))
        expect(files).toHaveLength(1)
        const savedPath = join(directory, files[0]!)
        expect(readFileSync(savedPath, 'utf16le')).toBe(intended)
        rmSync(savedPath)
        if (process.platform === 'win32' && scenario.endsWith('replaced')) {
          rmSync(path + '.old')
        }
      }
    }
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
})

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
