import { describe, expect, test } from 'bun:test'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { whichSync } from './which.js'

describe('whichSync', () => {
  test('does not execute shell syntax from a command name', () => {
    if (process.platform === 'win32') return
    const root = mkdtempSync(join(tmpdir(), 'moss-which-'))
    const marker = join(root, 'marker')
    try {
      expect(whichSync(`node; touch ${marker}`)).toBeNull()
      expect(existsSync(marker)).toBe(false)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})
