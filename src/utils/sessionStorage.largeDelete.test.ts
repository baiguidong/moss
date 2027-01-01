import { expect, test } from 'bun:test'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { streamRemoveMessageByUuid } from './sessionStorage.js'

test('removes a message from a transcript larger than the in-memory rewrite limit', async () => {
  const root = await mkdtemp(join(tmpdir(), 'moss-large-tombstone-'))
  const file = join(root, 'session.jsonl')
  const filler = 'x'.repeat(26 * 1024 * 1024)
  const target = 'target-message'
  try {
    await writeFile(file, `${JSON.stringify({ uuid: 'first', text: filler })}\n${JSON.stringify({ uuid: target, text: 'remove me' })}\n${JSON.stringify({ uuid: 'last', text: filler })}\n`)
    // The helper is streaming, so this remains bounded even when the file is
    // much larger than the old 50 MiB in-memory rewrite threshold.
    await streamRemoveMessageByUuid(file, target as never)
    const text = await readFile(file, 'utf8')
    expect(text).not.toContain(target)
    expect(text).toContain('first')
    expect(text).toContain('last')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
