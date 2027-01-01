import { afterEach, beforeEach, expect, test } from 'bun:test'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { localReviewPrompt } from './localReview.js'

let cwd: string
let base: string
const git = (...args: string[]) => execFileSync('git', ['-c', 'user.email=test@localhost', '-c', 'user.name=test', '-c', 'commit.gpgsign=false', ...args], { cwd, encoding: 'utf8' }).trim()
function write(path: string, content: string) {
  mkdirSync(dirname(join(cwd, path)), { recursive: true })
  writeFileSync(join(cwd, path), content)
}
const prompt = (target = '', options: Partial<Parameters<typeof localReviewPrompt>[1]> = {}) =>
  localReviewPrompt(target, { git: 'git', cwd, canRead: () => true, ...options })

beforeEach(() => {
  cwd = mkdtempSync(join(tmpdir(), 'moss-review-'))
  git('init', '-qb', 'main')
  write('REVIEW.md', '@rules.md\n@hidden/other.md\n')
  write('rules.md', '@unrelated.md')
  for (const dir of ['changed', 'changed/deep', 'other', 'TESTS', 'link']) write(dir + '/file', 'base')
  for (const dir of ['changed', 'changed/deep', 'other', 'TESTS']) write(dir + '/REVIEW.md', 'base')
  symlinkSync('../rules.md', join(cwd, 'link/REVIEW.md'))
  git('add', '.'); git('commit', '-qm', 'base')
  base = git('rev-parse', 'HEAD')
  git('update-ref', 'refs/remotes/origin/main', base)
  git('symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/main')
  git('switch', '-qc', 'topic')
  for (const dir of ['changed/deep', 'TESTS', 'link']) write(dir + '/file', 'topic')
  git('commit', '-qam', 'topic')
  write('REVIEW.md', '@dirty.md')
  write('other/file', 'dirty')
})
afterEach(() => rmSync(cwd, { recursive: true, force: true }))

test('default uses the fixed root, its immediate include and only eligible committed ancestors', async () => {
  const text = await prompt('', { cwd: join(cwd, 'changed') })
  for (const file of ['REVIEW.md', 'rules.md', 'changed/REVIEW.md', 'changed/deep/REVIEW.md'])
    expect(text).toContain('git show ' + base + ':' + file)
  for (const file of ['dirty.md', 'other/REVIEW.md', 'TESTS/REVIEW.md', 'link/REVIEW.md', 'unrelated.md', 'gh pr'])
    expect(text).not.toContain(file)
  expect(text).toContain('staged and unstaged')
})

test('explicit ranges respect both endpoints, including ranges away from HEAD', async () => {
  git('add', 'other/file'); git('commit', '-qm', 'other')
  for (const dots of ['..', '...']) {
    const text = await prompt('HEAD~2' + dots + 'HEAD~1')
    expect(text).toContain(base + dots + git('rev-parse', 'HEAD~1'))
    expect(text).toContain(':changed/deep/REVIEW.md')
    expect(text).not.toContain(':other/REVIEW.md')
  }
})

test('path, branch and PR select root rules only', async () => {
  for (const target of ['changed/file', 'topic', '42', '#42', 'https://github.com/a/b/pull/42']) {
    const text = await prompt(target)
    expect(text).toContain(base + ':REVIEW.md')
    expect(text).not.toContain(':changed/REVIEW.md')
    expect(text.includes('gh pr diff')).toBe(target.includes('42'))
  }
})

test('PR review scopes the diff to the requested PR, including --fix on either side', async () => {
  for (const target of ['42 --fix', '--fix 42', '#42 --fix', '--fix https://github.com/a/b/pull/42/']) {
    const text = await prompt(target)
    expect(text).toContain('gh pr diff 42' + (target.includes('github.com') ? ' -R a/b' : ''))
    expect(text).toContain('nothing was reviewed')
    expect(text).not.toContain('literal path')
    expect(text).toContain('Do not edit files')
  }
  expect(await prompt('42')).toContain('checked-out branch')
  for (const target of ['dir/42 --fix', '42 notes', '42 --fix more', '--fix 42; echo']) {
    expect(await prompt(target)).not.toContain('gh pr diff')
  }
})

test('skips rules when disabled, restricted by Read, or missing a local base', async () => {
  expect(await prompt('', { skipRules: 'project instructions are disabled' })).not.toContain('git show')
  const text = await prompt('', { canRead: p => basename(p) !== 'REVIEW.md' })
  expect(text).not.toContain('git show')
  expect(text).toContain('permissions')
  git('symbolic-ref', '--delete', 'refs/remotes/origin/HEAD')
  expect(await prompt()).toContain('origin default branch is unknown locally')
})
