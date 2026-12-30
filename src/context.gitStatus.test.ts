import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { getAgentSystemContext, getGitStatus, getSystemContext } from './context.js'
import { runWithCwdOverride } from './utils/cwd.js'

test('read-only agents skip Git context without dropping other overrides', async () => {
  const cwd = await mkdtemp(join(tmpdir(), 'moss-agent-status-'))
  const override = { gitStatus: 'snapshot', project: 'example' }
  try {
    await runWithCwdOverride(cwd, async () => {
      for (const type of ['Explore', 'Plan']) {
        assert.deepEqual(await getAgentSystemContext(type), {})
        assert.deepEqual(await getAgentSystemContext(type, override), { project: 'example' })
      }
      assert.equal(getSystemContext.cache.has(cwd), false)
      assert.equal(await getAgentSystemContext('general-purpose', override), override)
      getSystemContext.cache.set(cwd, Promise.resolve(override))
      assert.deepEqual(await getAgentSystemContext('general-purpose'), override)
    })
  } finally {
    getSystemContext.cache.delete(cwd)
    await rm(cwd, { recursive: true, force: true })
  }
})

test('the first Git status row keeps the index and worktree columns', async () => {
  const cwd = await mkdtemp(join(tmpdir(), 'moss-status-columns-'))
  const originalEnv = process.env.NODE_ENV
  const git = (...args: string[]) => execFileSync('git', [
    '-c', 'user.name=Test', '-c', 'user.email=test@example.invalid',
    '-c', 'commit.gpgsign=false', ...args,
  ], { cwd, windowsHide: true })
  try {
    git('init', '-q')
    await writeFile(join(cwd, 'first.txt'), 'original\n')
    git('add', 'first.txt')
    git('commit', '-qm', 'initial')
    git('config', 'color.ui', 'always')
    await writeFile(join(cwd, 'first.txt'), 'changed\n')
    process.env.NODE_ENV = 'development'
    await runWithCwdOverride(cwd, async () => {
      const snapshot = await getGitStatus()
      assert.ok(snapshot)
      assert.doesNotMatch(snapshot, /\x1b/)
      assert.ok(snapshot.includes('Status:\n M first.txt\n'))
      git('add', 'first.txt')
      getGitStatus.cache.delete(cwd)
      assert.ok((await getGitStatus())?.includes('Status:\nM  first.txt\n'))
    })
  } finally {
    getGitStatus.cache.delete(cwd)
    if (originalEnv === undefined) delete process.env.NODE_ENV
    else process.env.NODE_ENV = originalEnv
    await rm(cwd, { recursive: true, force: true })
  }
})

test('keep the branch and mark status unavailable when git status fails', async () => {
  const cwd = await mkdtemp(join(tmpdir(), 'moss-startup-status-'))
  const originalEnv = process.env.NODE_ENV
  try {
    execFileSync('git', ['init', '-q', '-b', 'status-test'], { cwd })
    process.env.NODE_ENV = 'development'
    await runWithCwdOverride(cwd, async () => {
      assert.ok((await getGitStatus())?.includes('Status:\n(clean)'))
      await writeFile(join(cwd, '.git', 'index'), 'invalid index')
      getGitStatus.cache.delete(cwd)
      const snapshot = await getGitStatus()
      assert.ok(snapshot?.includes('Status:\n(unavailable)'))
      assert.ok(snapshot.includes('Current branch: status-test'))
      assert.ok(!snapshot.includes('(clean)'))
    })
  } finally {
    getGitStatus.cache.delete(cwd)
    if (originalEnv === undefined) delete process.env.NODE_ENV
    else process.env.NODE_ENV = originalEnv
    await rm(cwd, { recursive: true, force: true })
  }
})
