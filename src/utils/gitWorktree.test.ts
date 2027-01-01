import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { getGitWorktreeName } from './git.js'

test('detects linked Git worktree names and omits the main checkout', async () => {
  const root = await mkdtemp(join(tmpdir(), 'moss-status-worktree-'))
  const linked = join(root, 'linked')
  const git = (...args: string[]) => execFileSync('git', args, { cwd: root })
  try {
    git('init', '-q')
    git('-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', 'commit', '--allow-empty', '-qm', 'initial')
    assert.equal(getGitWorktreeName(root), undefined)
    git('worktree', 'add', '-q', '-b', 'fixture-status', linked)
    assert.equal(getGitWorktreeName(linked), 'linked')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
