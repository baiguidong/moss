import { expect, spyOn, test } from 'bun:test'
import { getGitStatus } from './context.js'
import * as exec from './utils/execFileNoThrow.js'
import * as git from './utils/git.js'

test('bound the initial git status and omit a failed snapshot', async () => {
  const originalEnv = process.env.NODE_ENV
  const isGit = spyOn(git, 'getIsGit').mockResolvedValue(true)
  const run = spyOn(exec, 'execFileNoThrow')
  try {
    process.env.NODE_ENV = 'development'
    for (const code of [1, 0]) {
      getGitStatus.cache.clear()
      run.mockImplementation(async (_, args) => ({
        stdout: '', stderr: '', code: args.includes('status') ? code : 0,
      }))
      const context = await getGitStatus()
      if (code) expect(context).toBeNull()
      else expect(context).toContain('Status:\n(clean)')
    }
    const calls = run.mock.calls.filter(([, args]) => args.includes('status'))
    expect(calls.map(([, , options]) => options?.timeout)).toEqual([30_000, 30_000])
  } finally {
    run.mockRestore()
    isGit.mockRestore()
    getGitStatus.cache.clear()
    if (originalEnv === undefined) delete process.env.NODE_ENV
    else process.env.NODE_ENV = originalEnv
  }
})
