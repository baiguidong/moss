import { expect, test } from 'bun:test'
import { mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ExportFileExistsError, saveConversationExport } from './exportFile.js'

test('competing exports publish only one complete transcript and leave no staging files', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'moss-export-'))
  try {
    const filepath = join(dir, 'report.txt')
    const contents = ['first conversation', 'second conversation']
    const results = await Promise.allSettled(contents.map(text => saveConversationExport(filepath, text)))
    expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1)
    const rejected = results.find(result => result.status === 'rejected')
    expect(rejected?.reason).toBeInstanceOf(ExportFileExistsError)
    expect(await readFile(filepath, 'utf8')).toBe(contents[results.findIndex(result => result.status === 'fulfilled')])
    expect(await readdir(dir)).toEqual(['report.txt'])
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('only explicit overwrite replaces an existing export and preserves its permissions', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'moss-export-'))
  try {
    const filepath = join(dir, 'report.txt')
    await writeFile(filepath, 'original', { mode: 0o600 })
    const mode = (await stat(filepath)).mode
    await expect(saveConversationExport(filepath, 'new')).rejects.toBeInstanceOf(ExportFileExistsError)
    expect(await readFile(filepath, 'utf8')).toBe('original')
    await saveConversationExport(filepath, 'confirmed', true)
    expect(await readFile(filepath, 'utf8')).toBe('confirmed')
    expect((await stat(filepath)).mode).toBe(mode)
    expect(await readdir(dir)).toEqual(['report.txt'])
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
