import { afterEach, expect, test } from 'bun:test'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  clearInternalWrites,
  consumeInternalWrite,
  forgetInternalWrite,
  markInternalWrite,
  matchesInternalWrite,
} from './internalWrites.js'
import { readInternalWriteStatus } from './changeDetector.js'

afterEach(clearInternalWrites)

test('settings echo marks apply once to the exact bytes that were written', () => {
  const text = '{"language":"English"}\n'
  markInternalWrite('settings', text)
  const hash = consumeInternalWrite('settings', 5000)
  expect(hash).toBeDefined()
  expect(matchesInternalWrite(hash!, Buffer.from(text))).toBe(true)
  expect(matchesInternalWrite(hash!, Buffer.from(text.trim()))).toBe(false)
  expect(matchesInternalWrite(hash!, Buffer.from(text.replace('English', 'German')))).toBe(false)
  expect(consumeInternalWrite('settings', 5000)).toBeUndefined()
})

test('failed, replaced and expired writes cannot hide later edits', () => {
  markInternalWrite('file', 'first')
  markInternalWrite('file', 'last')
  const hash = consumeInternalWrite('file', 5000)!
  expect(matchesInternalWrite(hash, Buffer.from('first'))).toBe(false)
  expect(matchesInternalWrite(hash, Buffer.from('last'))).toBe(true)
  markInternalWrite('file', 'failed')
  forgetInternalWrite('file')
  expect(consumeInternalWrite('file', 5000)).toBeUndefined()
  markInternalWrite('file', 'expired')
  expect(consumeInternalWrite('file', 0)).toBeUndefined()
  expect(consumeInternalWrite('file', 5000)).toBeUndefined()
})

test('only a matching regular settings file suppresses its change event', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'moss-write-event-'))
  const file = join(dir, 'settings.json')
  try {
    markInternalWrite(file, '{}\n')
    const hash = consumeInternalWrite(file, 5000)!
    expect(await readInternalWriteStatus(file, hash)).toBe('absent')
    writeFileSync(file, '{}\n')
    expect(await readInternalWriteStatus(file, hash)).toBe('echo')
    writeFileSync(file, '{}\r\n')
    expect(await readInternalWriteStatus(file, hash)).toBe('changed')
    writeFileSync(file, ' '.repeat(2 * 1024 * 1024 + 1))
    expect(await readInternalWriteStatus(file, hash)).toBe('changed')
    expect(await readInternalWriteStatus(dir, hash)).toBe('changed')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
