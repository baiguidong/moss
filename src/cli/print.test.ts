import { expect, spyOn, test } from 'bun:test'
import { spawnSync } from 'node:child_process'
import * as permissions from '../utils/permissions/permissions.js'
import { mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runWithCwdOverride } from '../utils/cwd.js'
import { cleanupStaleAgentWorktrees, cleanupWorktree, copyWorktreeIncludeFiles, getCurrentWorktreeSession, keepWorktree, removeAgentWorktree, restoreWorktreeSession } from '../utils/worktree.js'
import * as sessionRestore from '../utils/sessionRestore.js'
import * as storage from '../utils/sessionStorage.js'
import { canBatchWith, createTextResultWriter, getCanUseToolFn, getPrintTurnCwd, handleSetPermissionMode, isDuplicatePrompt, isSdkModelSwitch, joinPromptValues, mergeSdkFlagSettings, restorePrintSessionMetadata, createModelSwitchHistory } from './print.js'

test('unsupported SDK permission modes leave the session untouched', () => {
  type Params = Parameters<typeof handleSetPermissionMode>
  const current = { mode: 'plan' } as Params[2]
  const replies: unknown[] = []
  const output = { enqueue: (value: unknown) => replies.push(value) } as unknown as Params[3]
  for (const mode of [null, 'auto', 'bubble', '', 'fake-mode', 'bypassPermissions']) {
    const result = handleSetPermissionMode({ mode }, 'test', current, output)
    expect(result).toBe(current)
    expect(replies.at(-1)).toMatchObject({ response: { request_id: 'test', subtype: 'error' } })
  }
  expect(JSON.stringify(replies)).not.toContain('fake-mode')
  expect(replies).toHaveLength(6)
})

test('model switch history follows the in-flight answer in arrival order', () => {
  const messages = ['question']
  const history = createModelSwitchHistory(messages)
  history.beginTurn()
  history.append(['changed to B'])
  history.append(['changed to C'])
  expect(messages).toEqual(['question'])
  messages.push('answer')
  history.finishTurn()
  history.finishTurn()
  expect(messages).toEqual(['question', 'answer', 'changed to B', 'changed to C'])
  history.append(['changed while idle'])
  expect(messages.at(-1)).toBe('changed while idle')
})

test('an invalid SDK settings patch cannot partially change the session model', () => {
  const previous = { language: 'french', alwaysThinkingEnabled: false, model: 'haiku' }
  const rejected = mergeSdkFlagSettings(previous, { model: 'sonnet', alwaysThinkingEnabled: 'invalid-value' })
  expect(rejected).not.toHaveProperty('settings')
  expect(rejected).toHaveProperty('error', expect.stringContaining('alwaysThinkingEnabled'))
  expect(JSON.stringify(rejected)).not.toContain('invalid-value')
  expect(mergeSdkFlagSettings(previous, { language: 'chinese' })).toEqual({
    settings: { language: 'chinese', alwaysThinkingEnabled: false, model: 'haiku' },
  })
})

test('SDK settings allow clearing one key and reject invalid nested values', () => {
  const previous = { language: 'french', model: 'haiku' }
  expect(mergeSdkFlagSettings(previous, { language: null })).toEqual({ settings: { model: 'haiku' } })
  expect(mergeSdkFlagSettings(previous, { permissions: { allow: 42 } })).toHaveProperty('error')
  expect(previous.language).toBe('french')
})

test('SDK model switches notify only when the resolved model changes', () => {
  expect(isSdkModelSwitch('sonnet', 'sonnet')).toBe(false)
  expect(isSdkModelSwitch('sonnet', 'local-probe363')).toBe(true)
  expect(isSdkModelSwitch('local-probe363', 'local-probe363')).toBe(false)
  expect(isSdkModelSwitch('local-probe363', 'sonnet')).toBe(true)
  expect(isSdkModelSwitch('local-probe363', ' local-probe363 ')).toBe(false)
})

test('worktree includes keep unquoted names in the root and ignored directories', async () => {
  const root = await mkdtemp(join(tmpdir(), 'moss-worktree-include-'))
  const repo = join(root, 'repo')
  const side = join(root, 'side')
  try {
    await mkdir(join(repo, '资源'), { recursive: true })
    expect(spawnSync('git', ['init'], { cwd: repo }).status).toBe(0)
    expect(spawnSync('git', ['config', 'core.quotePath', 'true'], { cwd: repo }).status).toBe(0)
    const names = ['入门.txt', '资源/目录.txt', 'space name.txt']
    await writeFile(join(repo, '.gitignore'), '*.txt\n资源/\n')
    await writeFile(join(repo, '.worktreeinclude'), names.join('\n'))
    for (const name of [...names, 'other.txt']) await writeFile(join(repo, name), name)
    expect((await copyWorktreeIncludeFiles(repo, side)).sort()).toEqual(names.sort())
    for (const name of names) expect(await readFile(join(side, name), 'utf8')).toBe(name)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('named worktree creation refuses symlinks before creating a branch', async () => {
  const { createWorktreeForSession } = await import('../utils/worktree.js')
  const root = await realpath(await mkdtemp(join(tmpdir(), 'moss-tree-link-')))
  const repo = join(root, 'repo')
  const outside = join(root, 'outside')
  const previous = getCurrentWorktreeSession()
  const git = (...args: string[]) => spawnSync('git', args, {
    cwd: repo, env: { HOME: root, PATH: process.env.PATH }, encoding: 'utf8',
  })
  try {
    await mkdir(repo)
    await mkdir(outside)
    expect(git('init', '-b', 'main').status).toBe(0)
    expect(git('-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', 'commit', '--allow-empty', '-m', 'base').status).toBe(0)
    const dir = join(repo, '.moss')
    await mkdir(dir)
    await symlink(outside, join(dir, 'worktrees'), 'junction')
    await runWithCwdOverride(repo, async () => {
      await expect(createWorktreeForSession('owner', 'side')).rejects.toThrow(/symlink/i)
    })
    expect(git('branch', '--list', 'worktree-side').stdout).toBe('')
    await expect(realpath(join(outside, 'side'))).rejects.toThrow()
  } finally {
    restoreWorktreeSession(previous)
    await rm(root, { recursive: true, force: true })
  }
})

test('named worktree creation removes an empty stale directory', async () => {
  const { createWorktreeForSession } = await import('../utils/worktree.js')
  const root = await realpath(await mkdtemp(join(tmpdir(), 'moss-stale-tree-')))
  const previous = getCurrentWorktreeSession()
  const tree = join(root, '.moss', 'worktrees', 'side')
  const git = (...args: string[]) => spawnSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', ...args], {
    cwd: root, env: { HOME: root, PATH: process.env.PATH }, encoding: 'utf8',
  })
  try {
    expect(git('init', '-b', 'main').status).toBe(0)
    expect(git('commit', '--allow-empty', '-m', 'base').status).toBe(0)
    await mkdir(tree, { recursive: true })
    await runWithCwdOverride(root, async () => {
      const session = await createWorktreeForSession('owner', 'side')
      expect(await realpath(session.worktreePath)).toBe(tree)
      expect(git('worktree', 'list', '--porcelain').stdout).toContain(tree)
    })
  } finally {
    restoreWorktreeSession(previous)
    await rm(root, { recursive: true, force: true })
  }
}, 30000)

test('reentering a named worktree counts its existing unpushed commits', async () => {
  const { createWorktreeForSession, inspectWorktreeChanges } = await import('../utils/worktree.js')
  const root = await realpath(await mkdtemp(join(tmpdir(), 'moss-resume-tree-')))
  const previous = getCurrentWorktreeSession()
  const tree = join(root, '.moss', 'worktrees', 'side')
  const git = (...args: string[]) => {
    const result = spawnSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', ...args], {
      cwd: root, env: { HOME: root, PATH: process.env.PATH }, encoding: 'utf8',
    })
    expect(result.status).toBe(0)
    return result.stdout.trim()
  }
  try {
    git('init', '-b', 'main')
    git('commit', '--allow-empty', '-m', 'base')
    git('worktree', 'add', '-b', 'worktree-side', tree)
    git('-C', tree, 'commit', '--allow-empty', '-m', 'local only')
    await runWithCwdOverride(root, async () => {
      const session = await createWorktreeForSession('owner', 'side')
      expect((await inspectWorktreeChanges(session))?.commits).toBe(1)
      await expect(cleanupWorktree()).rejects.toThrow(/Worktree not removed/)
      expect(git('log', '-1', '--format=%s', 'worktree-side')).toBe('local only')
      git('-C', tree, 'switch', '--detach', 'main')
      expect((await inspectWorktreeChanges(session))?.commits).toBe(1)
      git('-C', tree, 'switch', '-c', 'other')
      expect((await inspectWorktreeChanges(session))?.commits).toBe(1)
      await expect(cleanupWorktree()).rejects.toThrow(/Worktree not removed/)
      expect(git('log', '-1', '--format=%s', 'worktree-side')).toBe('local only')
    })
  } finally {
    restoreWorktreeSession(previous)
    await rm(root, { recursive: true, force: true })
  }
}, 30000)

test('even explicit discard protects another live session in the worktree', async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'moss-live-tree-')))
  const original = process.env.MOSS_CONFIG_DIR
  const previous = getCurrentWorktreeSession()
  const tree = join(root, 'tree')
  const nested = join(tree, 'sub')
  const registry = join(root, 'sessions')
  try {
    process.env.MOSS_CONFIG_DIR = root
    await mkdir(nested, { recursive: true })
    await mkdir(registry)
    const record = join(registry, process.ppid + '.json')
    const register = (cwd: string) => writeFile(record, JSON.stringify({ pid: process.ppid, cwd }))
    await runWithCwdOverride(tree, async () => {
      restoreWorktreeSession({
        sessionId: 'owner', worktreeName: 'tree', worktreePath: tree,
        originalCwd: root, originalHeadCommit: 'test', worktreeBranch: 'tree',
      })
      await register(nested)
      await expect(cleanupWorktree({ discardChanges: true })).rejects.toThrow(/another session/i)
      expect(getCurrentWorktreeSession()?.worktreePath).toBe(tree)
      const link = join(root, 'linked')
      await symlink(nested, link, 'junction')
      await register(link)
      await expect(cleanupWorktree({ discardChanges: true })).rejects.toThrow(/another session/i)
      await register(tree + '-other')
      await writeFile(join(registry, '0.json'), JSON.stringify({ pid: 0, cwd: tree }))
      await writeFile(join(registry, process.pid + '.json'), JSON.stringify({ pid: process.pid, cwd: tree }))
      await expect(cleanupWorktree({ discardChanges: true })).rejects.toThrow(/Failed to remove linked worktree/)
    })
  } finally {
    restoreWorktreeSession(previous)
    if (original === undefined) delete process.env.MOSS_CONFIG_DIR
    else process.env.MOSS_CONFIG_DIR = original
    await rm(root, { recursive: true, force: true })
  }
})

test('worktree removal reports a branch that Git could not delete', async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'moss-branch-lock-')))
  const repo = join(root, 'repo')
  const side = join(root, 'side')
  const previous = getCurrentWorktreeSession()
  const git = (...args: string[]) => {
    const result = spawnSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=test@example.invalid', ...args], {
      cwd: repo, encoding: 'utf8', env: { HOME: root, PATH: process.env.PATH },
    })
    expect(result.status, result.stderr).toBe(0)
    return result.stdout.trim()
  }
  try {
    await mkdir(repo)
    git('init', '-b', 'main')
    git('commit', '--allow-empty', '-m', 'initial')
    git('worktree', 'add', '-b', 'side', side)
    const head = git('rev-parse', 'side')
    await writeFile(join(repo, '.git', 'refs', 'heads', 'side.lock'), 'held')
    await runWithCwdOverride(side, async () => {
      restoreWorktreeSession({
        sessionId: 'branch-lock', worktreeName: 'side', worktreePath: side,
        originalCwd: repo, originalHeadCommit: head, worktreeBranch: 'side',
      })
      const retained: string[] = []
      const cwd = await cleanupWorktree({ onBranchDeleteFailure: name => retained.push(name) })
      expect(cwd).toBe(repo)
      expect(getCurrentWorktreeSession()).toBeNull()
      expect(retained).toEqual(['side'])
    })
    await expect(realpath(side)).rejects.toThrow()
    expect(git('rev-parse', 'side')).toBe(head)
  } finally {
    restoreWorktreeSession(previous)
    await rm(root, { recursive: true, force: true })
  }
}, 30000)

test.each(['session', 'agent'])('%s worktree removal prunes residual junctions without touching their targets', async mode => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'moss-junction-cleanup-')))
  const repo = join(root, 'repo')
  const side = join(root, 'side')
  const outside = join(root, 'outside')
  const previous = getCurrentWorktreeSession()
  const git = (cwd: string, ...args: string[]) => {
    const result = spawnSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=test@example.invalid', ...args], {
      cwd, encoding: 'utf8', env: { HOME: root, PATH: process.env.PATH },
    })
    expect(result.status).toBe(0)
  }
  try {
    await mkdir(repo)
    await mkdir(outside)
    await writeFile(join(outside, 'keep.txt'), 'KEEP-JUNCTION')
    git(repo, 'init', '-b', 'main')
    git(repo, 'commit', '--allow-empty', '-m', 'initial')
    git(repo, 'worktree', 'add', '-b', 'side', side)
    await symlink(outside, join(side, 'external'), 'junction')
    if (mode === 'agent') {
      expect(await removeAgentWorktree(side, 'side', repo)).toBe(true)
    } else {
      await runWithCwdOverride(side, async () => {
        restoreWorktreeSession({
          sessionId: 'junction-test', worktreeName: 'side', worktreePath: side,
          originalCwd: repo, originalHeadCommit: gitHead(repo), worktreeBranch: 'side',
        })
        await cleanupWorktree({ discardChanges: true })
      })
    }
    await expect(realpath(side)).rejects.toThrow()
    expect(await readFile(join(outside, 'keep.txt'), 'utf8')).toBe('KEEP-JUNCTION')
  } finally {
    restoreWorktreeSession(previous)
    await rm(root, { recursive: true, force: true })
  }
})

function gitHead(cwd: string): string {
  const result = spawnSync('git', ['rev-parse', 'HEAD'], { cwd, encoding: 'utf8' })
  expect(result.status).toBe(0)
  return result.stdout.trim()
}

test('stale cleanup preserves untracked drafts even when git status hides them', async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'moss-stale-')))
  const git = (...args: string[]) => {
    const result = spawnSync('git', args, { cwd: root, env: { HOME: root, PATH: process.env.PATH } })
    expect(result.status).toBe(0)
  }
  try {
    git('init', '-b', 'main')
    git('-c', 'user.name=Fixture', '-c', 'user.email=test@example.invalid', 'commit', '--allow-empty', '-m', 'initial')
    git('update-ref', 'refs/remotes/origin/main', 'HEAD')
    git('config', 'status.showUntrackedFiles', 'no')
    const dir = join(root, '.moss', 'worktrees')
    const dirty = join(dir, 'agent-a1234567')
    const clean = join(dir, 'agent-a7654321')
    git('worktree', 'add', '-b', 'worktree-agent-a1234567', dirty)
    git('worktree', 'add', '-b', 'worktree-agent-a7654321', clean)
    await writeFile(join(dirty, 'draft'), 'untracked')
    const removed = await runWithCwdOverride(root, () =>
      cleanupStaleAgentWorktrees(new Date(Date.now() + 60_000)))
    expect(removed).toBe(1)
    expect(await readFile(join(dirty, 'draft'), 'utf8')).toBe('untracked')
    await expect(realpath(clean)).rejects.toThrow()
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

for (const change of ['file', 'commit', 'index']) {
  test(`worktree cleanup rechecks a late ${change} before removing a session`, async () => {
    const root = await realpath(await mkdtemp(join(tmpdir(), 'moss-exit-')))
    const repo = join(root, 'repo')
    const side = join(root, 'side')
    const previous = getCurrentWorktreeSession()
    const git = (cwd: string, ...args: string[]) => {
      const result = spawnSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=test@example.invalid', ...args], {
        cwd, encoding: 'utf8', env: { HOME: root, PATH: process.env.PATH },
      })
      expect(result.status).toBe(0)
      return result.stdout.trim()
    }
    try {
      await mkdir(repo)
      git(repo, 'init', '-b', 'main')
      git(repo, 'commit', '--allow-empty', '-m', 'initial')
      git(repo, 'worktree', 'add', '-b', 'side', side)
      await runWithCwdOverride(side, async () => {
        restoreWorktreeSession({
          sessionId: 'test', worktreeName: 'side', worktreePath: side,
          originalCwd: repo, originalHeadCommit: git(repo, 'rev-parse', 'HEAD'), worktreeBranch: 'side',
        })
        const stale = { ...getCurrentWorktreeSession()! }
        await expect(cleanupWorktree({ discardChanges: true, expectedSession: stale }))
          .rejects.toThrow(/active worktree session changed/)
        if (change === 'file') await writeFile(join(side, 'new.txt'), 'saved')
        if (change === 'commit') git(side, 'commit', '--allow-empty', '-m', 'new')
        if (change === 'index') await writeFile(join(git(side, 'rev-parse', '--absolute-git-dir'), 'index'), 'invalid')
        await expect(cleanupWorktree({ interactiveExit: true, expectedSession: getCurrentWorktreeSession()! }))
          .rejects.toThrow(/Worktree not removed/)
        await expect(cleanupWorktree()).rejects.toThrow(/Worktree not removed/)
        expect(getCurrentWorktreeSession()?.worktreePath).toBe(side)
        expect(git(side, 'branch', '--show-current')).toBe('side')
        if (change === 'file') expect(await readFile(join(side, 'new.txt'), 'utf8')).toBe('saved')
      })
    } finally {
      restoreWorktreeSession(previous)
      await rm(root, { recursive: true, force: true })
    }
  })
}

test('keeping a restored worktree exits even when its original directory is gone', async () => {
  const side = await realpath(await mkdtemp(join(tmpdir(), 'moss-keep-')))
  const previous = getCurrentWorktreeSession()
  const processCwd = process.cwd()
  try {
    await runWithCwdOverride(side, async () => {
      restoreWorktreeSession({
        sessionId: 'test', worktreeName: 'side', worktreePath: side,
        originalCwd: join(side, 'deleted'),
      })
      expect(await keepWorktree()).toBe(side)
      expect(getCurrentWorktreeSession()).toBeNull()
      expect(process.cwd()).toBe(processCwd)
    })
  } finally {
    restoreWorktreeSession(previous)
    await rm(side, { recursive: true, force: true })
  }
})

test('print restores a saved worktree only when continuing the original session', () => {
  const worktreeSession = { worktreePath: '/fixture/side' } as never
  const meta = { worktreeSession, tag: 'saved' }
  const restore = spyOn(sessionRestore, 'restoreWorktreeForResume').mockImplementation(() => {})
  const metadata = spyOn(storage, 'restoreSessionMetadata').mockImplementation(() => {})
  try {
    restorePrintSessionMetadata(meta, false)
    expect(restore).toHaveBeenCalledWith(worktreeSession)
    expect(metadata).toHaveBeenCalledWith(meta)
    restorePrintSessionMetadata(meta, true)
    expect(restore).toHaveBeenCalledTimes(1)
    expect(metadata).toHaveBeenLastCalledWith({ tag: 'saved', worktreeSession: undefined })
    restorePrintSessionMetadata({ worktreeSession: null }, false)
    expect(metadata).toHaveBeenLastCalledWith({ worktreeSession: null })
  } finally {
    restore.mockRestore()
    metadata.mockRestore()
  }
})

test('only an unanswered prompt can be retried once with its stored UUID', () => {
  const received = new Set<string>()
  expect(isDuplicatePrompt('done', true, received, 'pending')).toBe(true)
  expect(isDuplicatePrompt('pending', true, received, 'pending')).toBe(false)
  received.add('pending')
  expect(isDuplicatePrompt('pending', true, received, 'pending')).toBe(true)
  expect(isDuplicatePrompt('new', false, received, 'pending')).toBe(false)
  expect(isDuplicatePrompt('done', true, received, undefined)).toBe(true)
})

test('text results print immediately with a blank line between completed turns', () => {
  const chunks: string[] = []
  const write = createTextResultWriter(text => chunks.push(text), { maxTurns: 1 })
  write({ subtype: 'success', result: 'first' })
  expect(chunks).toEqual(['first\n'])
  write({ subtype: 'success', result: 'second\n' })
  write({ subtype: 'error_max_turns' })
  write({ subtype: 'success', result: 'last' })
  expect(chunks.join('')).toBe('first\n\nsecond\n\nError: Reached max turns (1)\n\nlast\n')
})

test('text errors retain only incomplete main response blocks from this turn', () => {
  const chunks: string[] = []
  const write = createTextResultWriter(text => chunks.push(text), {})
  const assistant = (id: string, text: string, parent: string | null = null) => ({
    type: 'assistant', parent_tool_use_id: parent,
    message: { id, stop_reason: null, content: [{ type: 'text', text }] },
  } as Parameters<typeof write>[0])
  const failure = { subtype: 'success', is_error: true, result: 'interrupted' } as const
  write(assistant('old', 'abandoned'))
  write(assistant('new', 'first'))
  write(assistant('new', 'second'))
  write(assistant('worker', 'private', 'tool'))
  write(failure)
  write(failure)
  write(assistant('normal', 'unused'))
  write({ subtype: 'success', result: 'done' })
  expect(chunks.join('')).toBe('first\nsecond\ninterrupted\n\ninterrupted\n\ndone\n')
})

test('only a shell timer can label exit 143 as a timeout', () => {
  const probe = `
    import { EventEmitter } from 'node:events'
    const { wrapSpawn } = await import('./src/utils/ShellCommand.ts')
    for (const timedOut of [false, true]) {
      const child = new EventEmitter()
      const shell = wrapSpawn(child, new AbortController().signal, 20, {
        getStdout: () => 'first', getStderr: () => '',
      })
      if (!timedOut) child.emit('exit', 143, null)
      const { code, stderr, stdout } = await shell.result
      console.log(JSON.stringify([code, stderr, stdout]))
    }
  `
  const child = spawnSync(process.execPath, ['-e', probe], { encoding: 'utf8', timeout: 20000 })
  expect(child.status, child.stderr).toBe(0)
  expect(child.stdout.trim().split('\n').map(line => JSON.parse(line))).toEqual([
    [143, '', 'first'],
    [143, 'Command timed out after 20ms', 'first'],
  ])
}, 25000)

test('shutdown waits for a pending shell tree kill after the tool result settles', () => {
  // Keep the mocked tree-kill and process cleanup registry local to this probe.
  const probe = `
    import { mock } from 'bun:test'
    import { EventEmitter } from 'node:events'
    let complete
    mock.module('tree-kill', () => ({
      default: (_pid, _signal, callback) => { complete = callback },
    }))
    const { wrapSpawn } = await import('./src/utils/ShellCommand.ts')
    const { runCleanupFunctions } = await import('./src/utils/cleanupRegistry.ts')
    const controller = new AbortController()
    const child = Object.assign(new EventEmitter(), { pid: 'mock-shell' })
    const shell = wrapSpawn(child, controller.signal, 5000, {
      getStdout: () => '', getStderr: () => '',
    })
    controller.abort()
    const result = await shell.result
    let finished = false
    const cleanup = runCleanupFunctions().then(() => { finished = true })
    await Bun.sleep(5)
    if (!result.interrupted || finished) throw Error('shutdown did not wait for tree termination')
    complete()
    await cleanup
    if (!finished) throw Error('shutdown did not resume')
    console.log('done')
  `
  const child = spawnSync(process.execPath, ['-e', probe], { encoding: 'utf8', timeout: 20000 })
  expect(child.status, child.stderr).toBe(0)
  expect(child.stdout.trim()).toBe('done')
}, 25000)

test('print keeps the current shell directory between turns until it disappears', async () => {
  const initial = process.cwd()
  const dir = await realpath(await mkdtemp(join(tmpdir(), 'moss-print-cwd-')))
  try {
    await runWithCwdOverride(dir, async () => {
      expect(await getPrintTurnCwd()).toBe(dir)
      expect(process.cwd()).toBe(initial)
      await rm(dir, { recursive: true })
      expect(await getPrintTurnCwd()).toBe(initial)
    })
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('plain print offers only unresolved asks to PermissionRequest hooks', async () => {
  const canUse = getCanUseToolFn(undefined, {} as never, () => [])
  const args: Parameters<typeof canUse> = [
    {} as never, { path: 'a' },
    { getAppState: () => ({ toolPermissionContext: { mode: 'default' } }) } as never,
    {} as never, 'id',
  ]
  const ask = { behavior: 'ask' as const, message: 'confirm', suggestions: [] }
  const deny = { behavior: 'deny' as const, message: 'blocked', decisionReason: { type: 'other' as const, reason: 'test' } }
  const check = spyOn(permissions, 'hasPermissionsToUseTool').mockResolvedValue(ask)
  const hook = spyOn(permissions, 'runPermissionRequestHooksForHeadlessAgent')
    .mockResolvedValueOnce(deny).mockResolvedValue(null)
  try {
    expect(await canUse(...args)).toBe(deny)
    expect(hook).toHaveBeenCalledWith(args[0], args[1], 'id', args[2], 'default', [])
    expect(await canUse(...args)).toBe(ask)
    args[5] = ask
    expect(await canUse(...args)).toBe(ask)
    args[5] = undefined
    check.mockResolvedValue(deny)
    expect(await canUse(...args)).toBe(deny)
    expect(hook).toHaveBeenCalledTimes(2)
    expect(check).toHaveBeenCalledTimes(3)
  } finally {
    hook.mockRestore()
    check.mockRestore()
  }
})

const text = (value: string) => ({ type: 'text' as const, text: value })

test('separate queued prompts at text boundaries without changing their input blocks', () => {
  const blocks = [text('a'), text('b\n')]
  expect(joinPromptValues([blocks, 'c', [text('d')]])).toEqual([
    text('a'), text('b\n\n'), text('c\n'), text('d'),
  ])
  expect(blocks[1]?.text).toBe('b\n')
  expect(joinPromptValues([blocks])).toBe(blocks)
  expect(joinPromptValues(['a', 'b'])).toBe('a\nb')
})

test('non-text boundaries do not gain text or separators', () => {
  const image = { type: 'image', source: { type: 'url', url: 'https://example.org/image' } } as const
  expect(joinPromptValues(['a', [image], 'b'])).toEqual([text('a'), image, text('b')])
})

test('a stopped prompt stays separate from new input after a pending model change', () => {
  const next = { mode: 'prompt' as const, value: 'continue' }
  const stopped = { ...next, value: 'stop', interruptedBeforeStart: true }
  expect(canBatchWith(stopped, next)).toBe(false)
  expect(canBatchWith(next, stopped)).toBe(false)
  expect(canBatchWith(next, { ...next })).toBe(true)
})

test('only matching terminal task notifications share a model request', () => {
  const done = { mode: 'task-notification' as const, value: '<status>completed</status>' }
  const prompt = { mode: 'prompt' as const, value: 'next' }
  for (const status of ['completed', 'failed', 'killed', 'stopped']) {
    expect(canBatchWith(done, { ...done, value: '<status>' + status + '</status>' })).toBe(true)
  }
  expect(canBatchWith(done, prompt)).toBe(false)
  expect(canBatchWith(prompt, done)).toBe(false)
  expect(canBatchWith(done, { ...done, value: '<progress>part</progress>' })).toBe(false)
  expect(canBatchWith({ ...done, value: 'pending' }, done)).toBe(false)
  expect(canBatchWith(done, { ...done, workload: 'other' })).toBe(false)
  expect(canBatchWith(done, { ...done, isMeta: true })).toBe(false)
  expect(canBatchWith(done, undefined)).toBe(false)
})
