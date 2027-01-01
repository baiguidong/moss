import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

test('a cleared draft recalls its own attachments without persisting them', () => {
  const home = mkdtempSync(join(tmpdir(), 'moss-draft-'))
  try {
    const child = spawnSync(process.execPath, ['-e', `
      const { addToHistory, makeHistoryReader, clearPendingHistoryEntries } = await import('./src/history.ts')
      const { runCleanupFunctions } = await import('./src/utils/cleanupRegistry.ts')
      const display = '[Image #1] [Pasted text #2]'
      const now = Date.now()
      Date.now = () => now
      addToHistory(display)
      addToHistory(display, {
        1: { id: 1, type: 'image', content: 'private-image' },
        2: { id: 2, type: 'text', content: 'private-text' },
      })
      await runCleanupFunctions()
      const sizes = async () => {
        const entries = []
        for await (const entry of makeHistoryReader()) entries.push(Object.keys(entry.pastedContents).length)
        return entries
      }
      const before = await sizes()
      clearPendingHistoryEntries()
      const raw = await Bun.file(process.env.HOME + '/history.jsonl').text()
      console.log(JSON.stringify([before, await sizes(), raw.includes('private-')]))
    `], {
      cwd: new URL('../', import.meta.url),
      env: { HOME: home, MOSS_CONFIG_DIR: home, MOSS_HOME: home, PATH: process.env.PATH },
      encoding: 'utf8',
      timeout: 10000,
    })
    assert.equal(child.status, 0, child.stderr)
    assert.deepEqual(JSON.parse(child.stdout), [[2, 0], [0, 0], false])
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
})

test('failed history appends preserve pending prompts and respect undo during writes', () => {
  const home = mkdtempSync(join(tmpdir(), 'moss-history-'))
  try {
    const child = spawnSync(process.execPath, ['-e', `
      import { mock } from 'bun:test'
      import fs from 'node:fs/promises'
      const append = fs.appendFile
      let attempts = 0
      mock.module('fs/promises', () => ({
        ...fs,
        appendFile: async (...args) => {
          if (++attempts === 1) {
            addToHistory('second')
            throw Error('temporary failure')
          }
          if (attempts === 3) removeLastFromHistory()
          return append(...args)
        },
      }))
      const { addToHistory, makeHistoryReader, removeLastFromHistory } = await import('./src/history.ts')
      const { runCleanupFunctions } = await import('./src/utils/cleanupRegistry.ts')
      addToHistory('first')
      await runCleanupFunctions()
      addToHistory('undone')
      await runCleanupFunctions()
      const entries = []
      for await (const entry of makeHistoryReader()) entries.push(entry.display)
      console.log(JSON.stringify({ entries, attempts }))
    `], {
      cwd: new URL('../', import.meta.url),
      env: { HOME: home, MOSS_CONFIG_DIR: home, MOSS_HOME: home, PATH: process.env.PATH },
      encoding: 'utf8',
      timeout: 10000,
    })
    assert.equal(child.status, 0, child.stderr)
    assert.deepEqual(JSON.parse(child.stdout), { entries: ['second', 'first'], attempts: 3 })
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
})
