import { expect, test } from 'bun:test'
import { mkdtemp, open, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DesktopTranscriptWrites } from '../desktopTranscriptWrites.js'

test('holds partial UTF-8 writes and serializes retries without duplicating bytes or crossing files', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'moss-transcript-'))
  const file = join(dir, 'a.jsonl')
  try {
    let broken = true
    let partial = false
    let retry: (() => Promise<void>) | undefined
    const events: string[] = []
    const writer = new DesktopTranscriptWrites(file, (error, fn) => {
      events.push(error?.message || 'saved')
      retry = fn
    }, () => {}, async path => {
      const fd = await open(path, 'a')
      const write = fd.write.bind(fd)
      fd.write = (async (bytes: Buffer) => {
        if (broken && partial) throw new Error('ENOSPC')
        partial = true
        return write(broken ? bytes.subarray(0, 3) : bytes)
      }) as typeof fd.write
      return fd
    })
    const first = '"回答"\n'
    writer.append(first)
    await writer.flush()
    expect(events).toEqual(['ENOSPC'])
    writer.append('"追加"\n')
    const otherFile = join(dir, 'b.jsonl')
    const other = new DesktopTranscriptWrites(otherFile, () => {}, () => {})
    other.append('1\n')
    await other.flush()
    expect(await readFile(otherFile, 'utf8')).toBe('1\n')
    await Promise.all([retry!(), retry!()])
    expect(events).toEqual(['ENOSPC', 'ENOSPC'])
    broken = false
    await rename(file, file + '.original')
    await writeFile(file, 'abc')
    await retry!()
    expect(events.at(-1)).toContain('恢复原文件')
    expect(await readFile(file, 'utf8')).toBe('abc')
    await rename(file + '.original', file)
    await Promise.all([retry!(), retry!()])
    expect(events.at(-1)).toBe('saved')
    expect(await readFile(file, 'utf8')).toBe(first + '"追加"\n')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
