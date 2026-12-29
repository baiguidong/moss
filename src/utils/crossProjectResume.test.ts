import { expect, test } from 'bun:test'
import { getOriginalCwd } from '../bootstrap/state.js'
import type { LogOption } from '../types/logs.js'
import { checkCrossProjectResume } from './crossProjectResume.js'

function select(projectPath: string) {
  const log = { projectPath, sessionId: '12345678-1234-4321-8765-123456789012' } as LogOption
  return checkCrossProjectResume(log, true, [])
}

test.skipIf(process.platform !== 'win32')('all projects resumes the same Windows directory across drive and slash styles', () => {
  const cwd = getOriginalCwd()
  const alternate = cwd.replace(/^[a-z](?=:)/i, c =>
    c === c.toLowerCase() ? c.toUpperCase() : c.toLowerCase(),
  )
  for (const path of [alternate, cwd.replaceAll('\\', '/'), alternate.replaceAll('\\', '/')]) {
    expect(select(path).isCrossProject).toBe(false)
  }
})

test('a sibling remains a separate project', () => {
  expect(select(getOriginalCwd() + '-other').isCrossProject).toBe(true)
})
