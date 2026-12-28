import { expect, test } from 'bun:test'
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
        expect((await fetchGitDiff())?.stats.linesAdded).toBe(1)
        git('add', 'sample.txt')
        await writeFile(file, 'new\n')
        expect((await fetchGitDiff())?.stats).toEqual({
          filesCount: 1, linesAdded: 1, linesRemoved: 0,
        })
        expect((await fetchGitDiffHunks()).get('sample.txt')?.[0]?.lines).toEqual(['+new'])
        git('-c', 'user.name=Test', '-c', 'user.email=test@example.invalid',
          '-c', 'commit.gpgsign=false', 'commit', '-qm', 'initial')
        for (const option of ['color.ui', 'color.diff']) {
          git('config', option, 'always')
          expect((await fetchGitDiff())?.stats).toEqual({
            filesCount: 1, linesAdded: 1, linesRemoved: 1,
          })
          const hunks = await fetchGitDiffHunks()
          expect(hunks.get('sample.txt')?.[0]?.lines).toEqual(['-old', '+new'])
          git('config', '--unset', option)
        }
        const head = join(cwd, 'HEAD')
        await writeFile(head, 'file')
        expect((await fetchGitDiff())?.stats.linesAdded).toBe(1)
        expect((await fetchGitDiffHunks()).has('sample.txt')).toBe(true)
        await rm(head)
        await mkdir(head)
        expect((await fetchGitDiff())?.stats.linesAdded).toBe(1)
        expect((await fetchGitDiffHunks()).has('sample.txt')).toBe(true)
      })
    } finally {
      process.chdir(original)
    }
  } finally {
    await rm(cwd, { recursive: true, force: true })
  }
})
