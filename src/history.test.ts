import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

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
