import assert from 'node:assert/strict'
import { test } from 'node:test'
import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runWithCwdOverride } from './cwd.js'
import { fetchGitDiff, fetchGitDiffHunks } from './gitDiff.js'

test('diff statistics and hunks handle new repos, forced colors and HEAD paths', async () => {
  const cwd = await mkdtemp(join(tmpdir(), 'moss-color-diff-'))
  const git = (...args: string[]) => execFileSync('git', args, { cwd })
  try {
    git('init', '-q')
    const file = join(cwd, 'sample.txt')
    await writeFile(file, 'old\n')
    const original = process.cwd()
    process.chdir(cwd)
    try {
      await runWithCwdOverride(cwd, async () => {
        git('add', '-N', 'sample.txt')
        assert.equal((await fetchGitDiff())?.stats.linesAdded, 1)
        git('add', 'sample.txt')
        await writeFile(file, 'new\n')
        assert.deepEqual((await fetchGitDiff())?.stats, {
          filesCount: 1, linesAdded: 1, linesRemoved: 0,
        })
        assert.deepEqual((await fetchGitDiffHunks()).get('sample.txt')?.[0]?.lines, ['+new'])
        git('-c', 'user.name=Test', '-c', 'user.email=test@example.invalid',
          '-c', 'commit.gpgsign=false', 'commit', '-qm', 'initial')
        for (const option of ['color.ui', 'color.diff']) {
          git('config', option, 'always')
          assert.deepEqual((await fetchGitDiff())?.stats, {
            filesCount: 1, linesAdded: 1, linesRemoved: 1,
          })
          const hunks = await fetchGitDiffHunks()
          assert.deepEqual(hunks.get('sample.txt')?.[0]?.lines, ['-old', '+new'])
          git('config', '--unset', option)
        }
        const head = join(cwd, 'HEAD')
        await writeFile(head, 'file')
        assert.equal((await fetchGitDiff())?.stats.linesAdded, 1)
        assert.equal((await fetchGitDiffHunks()).has('sample.txt'), true)
        await rm(head)
        await mkdir(head)
        assert.equal((await fetchGitDiff())?.stats.linesAdded, 1)
        assert.equal((await fetchGitDiffHunks()).has('sample.txt'), true)
        const name = '\u8bf4\u660e.txt'
        await writeFile(join(cwd, name), 'contents\n')
        assert.equal((await fetchGitDiff())?.perFileStats.get(name)?.isUntracked, true)
        git('add', name)
        assert.equal((await fetchGitDiff())?.perFileStats.get(name)?.added, 1)
        assert.deepEqual((await fetchGitDiffHunks()).get(name)?.[0]?.lines, ['+contents'])
      })
    } finally {
      process.chdir(original)
    }
  } finally {
    await rm(cwd, { recursive: true, force: true })
  }
})
