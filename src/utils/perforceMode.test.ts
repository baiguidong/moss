import { describe, expect, test } from 'bun:test'
import { getPerforceReadonlyMessage } from './perforceMode.js'

describe('getPerforceReadonlyMessage', () => {
  test('reports a read-only file only in Perforce mode', () => {
    const previous = process.env.CLAUDE_CODE_PERFORCE_MODE
    process.env.CLAUDE_CODE_PERFORCE_MODE = '1'
    try {
      expect(getPerforceReadonlyMessage('/repo/file.ts', 0o444)).toContain('p4 edit /repo/file.ts')
      expect(getPerforceReadonlyMessage('/repo/file.ts', 0o644)).toBeUndefined()
    } finally {
      if (previous === undefined) delete process.env.CLAUDE_CODE_PERFORCE_MODE
      else process.env.CLAUDE_CODE_PERFORCE_MODE = previous
    }
  })

  test('does not affect regular mode', () => {
    const previous = process.env.CLAUDE_CODE_PERFORCE_MODE
    delete process.env.CLAUDE_CODE_PERFORCE_MODE
    try {
      expect(getPerforceReadonlyMessage('/repo/file.ts', 0o444)).toBeUndefined()
    } finally {
      if (previous !== undefined) process.env.CLAUDE_CODE_PERFORCE_MODE = previous
    }
  })
})
