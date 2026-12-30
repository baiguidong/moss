import { expect, spyOn, test } from 'bun:test'
import * as exec from './execFileNoThrow.js'
import { inspectWorktreeForExit, inspectWorktreeChanges, type WorktreeSession } from './worktree.js'

const session: WorktreeSession = {
  originalCwd: process.cwd(),
  worktreePath: process.cwd(),
  worktreeName: 'exit-test',
  worktreeBranch: 'worktree-exit-test',
  originalHeadCommit: 'abc123',
  sessionId: 'worktree-exit-test',
}

for (const failed of ['status', 'rev-list', 'neither']) {
  test('interactive worktree exit bounds both Git checks and preserves known counts: ' + failed, async () => {
    const run = spyOn(exec, 'execFileNoThrowWithCwd').mockImplementation(async (_, args) => {
      if (args[0] === failed) return { code: 1, stdout: '', stderr: 'timeout' }
      return { code: 0, stdout: args[0] === 'status' ? '?? draft.txt\n' : '2', stderr: '' }
    })
    try {
      expect(await inspectWorktreeForExit(session)).toEqual({
        changedFiles: failed === 'status' ? null : 1,
        commits: failed === 'rev-list' ? null : 2,
      })
      const options = run.mock.calls.map(([, args, opts]) => [args[0], opts?.timeout])
      expect(options).toContainEqual(['status', 15000])
      expect(options).toContainEqual(['rev-list', 5000])
      if (failed !== 'neither') expect(await inspectWorktreeChanges(session)).toBeNull()
    } finally {
      run.mockRestore()
    }
  })
}
