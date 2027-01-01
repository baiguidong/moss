import { expect, test } from 'bun:test'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { checkWorktreeTarget } from './worktreeIsolation.js'

const shared = '/repo'
const root = '/repo/.moss/worktrees/worker'

test('Git targets outside the active worktree are rejected before execution', async () => {
  for (const command of [
    'git -C /repo status', 'git -C ../../.. add --dry-run memo',
    'git --git-dir=/repo/.git status', 'git --work-tree /repo status',
    'GIT_DIR=/repo/.git GIT_WORK_TREE=/repo git status',
    'env GIT_WORK_TREE=/repo git status', 'cd /repo && git status',
    'git -C /repo/.moss/worktrees/other status',
    'git --no-optional-locks -C "/repo/path with space" status',
  ]) {
    await expect(checkWorktreeTarget(root, shared, root, { command })).rejects.toThrow('worktree')
  }
})

test('local Git operations, unrelated repositories, shell text and loops keep their permissions', async () => {
  for (const command of [
    'git -C . status', 'git -C sub -C .. status', 'git -C /repo-other status',
    'git status -- tests/eval x/source', 'git log -1', 'echo "git -C /repo status"',
    'for p in tests/eval x/source; do echo "$p"; done; source /dev/null',
    'echo "$(pwd)"',
  ]) {
    await expect(checkWorktreeTarget(root, shared, root, { command })).resolves.toBeUndefined()
  }
})

test('edits to existing and new paths in the shared checkout fail, including linked ancestors', async () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'worktree-scope-')))
  try {
    const local = join(dir, 'worker')
    mkdirSync(local)
    symlinkSync(dir, join(local, 'link'), 'junction')
    for (const file of ['../new.txt', 'link/new.txt', join(dir, 'new.txt')]) {
      await expect(checkWorktreeTarget(local, dir, local, { file })).rejects.toThrow('worktree')
    }
    for (const file of ['new.txt', join(local, 'new.txt'), dir + '-other/new.txt']) {
      await expect(checkWorktreeTarget(local, dir, local, { file })).resolves.toBeUndefined()
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
