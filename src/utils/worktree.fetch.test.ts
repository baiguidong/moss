import { expect, test } from 'bun:test'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

test('worktree fetch disables Credential Manager prompts without changing the parent environment', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'moss-fetch-'))
  try {
    const trace = join(cwd, 'git-trace.json')
    const env = {
      ...process.env,
      HOME: cwd,
      USERPROFILE: cwd,
      MOSS_CONFIG_DIR: join(cwd, '.moss'),
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_CONFIG_GLOBAL: join(cwd, 'empty.gitconfig'),
    }
    const git = (...args: string[]) => execFileSync('git', args, { cwd, env })
    git('init', '-q', '-b', 'main')
    git('-c', 'user.name=Test', '-c', 'user.email=test@localhost', 'commit', '--allow-empty', '-qm', 'initial')
    git('remote', 'add', 'origin', cwd)
    const modulePath = JSON.stringify(join(import.meta.dir, 'worktree.ts'))
    const output = execFileSync(process.execPath, ['-e', `
      const { createWorktreeForSession } = await import(${modulePath})
      await createWorktreeForSession('test', 'probe')
      console.log(process.env.GCM_INTERACTIVE)
      process.exit(0)
    `], {
      cwd,
      env: {
        ...env,
        GCM_INTERACTIVE: 'always',
        GIT_TRACE2_EVENT: trace,
        GIT_TRACE2_ENV_VARS: 'GCM_INTERACTIVE,GIT_TERMINAL_PROMPT',
      },
      encoding: 'utf8',
    })
    expect(output.trim()).toEndWith('always')
    const events = readFileSync(trace, 'utf8').trim().split(/\r?\n/).map(line => JSON.parse(line))
    const fetch = events.find(e => e.event === 'start' && e.argv.includes('fetch'))
    expect(fetch).toBeDefined()
    const settings = events.filter(e => e.sid === fetch.sid && e.event === 'def_param')
    expect(Object.fromEntries(settings.map(e => [e.param, e.value]))).toMatchObject({
      GIT_TERMINAL_PROMPT: '0',
      GCM_INTERACTIVE: 'never',
    })
  } finally {
    rmSync(cwd, { recursive: true, force: true })
  }
}, 30000)
