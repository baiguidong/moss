import { expect, test } from 'bun:test'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, rmdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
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

test('a session from a discovered worktree resumes without a cd hint', () => {
  const worktree = getOriginalCwd() + '-worktree'
  const result = checkCrossProjectResume(
    { projectPath: worktree, sessionId: '12345678-1234-4321-8765-123456789012' } as LogOption,
    true,
    [getOriginalCwd(), worktree],
  )
  expect(result).toEqual({
    isCrossProject: true,
    isSameRepoWorktree: true,
    projectPath: worktree,
  })
})

test.skipIf(process.platform !== 'win32')('Windows PowerShell resumes only after changing to the literal directory', () => {
  const root = mkdtempSync(join(tmpdir(), 'resume-'))
  const target = join(root, "team's [project]")
  const check = select(target)
  if (!check.isCrossProject || check.isSameRepoWorktree) throw new Error('missing hint')
  const run = () => {
    const result = spawnSync('powershell.exe', [
      '-NoProfile', '-NonInteractive', '-Command',
      'function claude { (Get-Location).Path; $args -join " " }; ' + check.command,
    ], { cwd: root, encoding: 'utf8', windowsHide: true })
    return result.stdout.trim().split(/\r?\n/)
  }
  try {
    expect(run()).toEqual([''])
    mkdirSync(target)
    expect(run()).toEqual([target, '--resume 12345678-1234-4321-8765-123456789012'])
  } finally {
    if (existsSync(target)) rmdirSync(target)
    rmdirSync(root)
  }
}, 30000)
