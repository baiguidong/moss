import { expect, test } from 'bun:test'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readFileInRange } from './readFileInRange.js'
import { assertWritableText, textFileEncoding } from './textFileEncoding.js'

test('edits validate every UTF-8 byte and allow a literal replacement character', () => {
  const invalid = Buffer.concat([Buffer.alloc(8192, 65), Buffer.from([0xe9])])
  expect(() => assertWritableText(invalid, textFileEncoding(invalid))).toThrow('not valid UTF-8')
  const valid = Buffer.from('上海 �')
  expect(() => assertWritableText(valid, textFileEncoding(valid))).not.toThrow()
})

test('odd UTF-16LE is readable but only a whole-file replacement may discard its last byte', () => {
  const bytes = Buffer.from([0xff, 0xfe, 65, 0, 66])
  expect(() => assertWritableText(bytes, textFileEncoding(bytes))).toThrow('odd number')
  expect(() => assertWritableText(bytes, textFileEncoding(bytes), 'write')).not.toThrow()
  expect(() => assertWritableText(bytes.subarray(0, 4), 'utf16le')).not.toThrow()
})

test('streaming preserves a UTF-8 character split across chunks and flags incomplete tails', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'moss-encoding-'))
  const file = join(dir, 'text')
  try {
    const body = 'a'.repeat(512 * 1024 - 1) + '海�'
    for (const [bytes, content, issue] of [
      [Buffer.from(body), body, undefined],
      [Buffer.concat([Buffer.from(body), Buffer.from([0xc3])]), body + '�', 'invalidUtf8'],
      [Buffer.concat([Buffer.from('\uFEFF海�', 'utf16le'), Buffer.from([0x42])]), '海�', 'oddUtf16'],
    ] as const) {
      await writeFile(file, bytes)
      for (const keepFirstLinePrefix of [false, true]) {
        const result = await readFileInRange(file, 0, 1, undefined, undefined, { keepFirstLinePrefix })
        expect(result.content).toBe(content)
        expect(result.encodingIssue).toBe(issue)
      }
    }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
