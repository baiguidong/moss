import { expect, test } from 'bun:test'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { getEmptyToolPermissionContext } from '../../Tool.js'
import { checkPathConstraints } from './pathValidation.js'

test.skipIf(process.platform !== 'win32')('Git Bash emulated links require approval before writing', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'moss-msys-link-'))
  try {
    const context = {
      ...getEmptyToolPermissionContext(),
      mode: 'acceptEdits' as const,
      workingDirectoriesOverride: [cwd],
    }
    const check = (command: string) => checkPathConstraints({ command }, cwd, context)
    writeFileSync(join(cwd, 'original.txt'), 'ordinary file')
    mkdirSync(join(cwd, 'folder'))
    const git = execFileSync('git', ['--exec-path'], { encoding: 'utf8' }).trim()
    const ln = join(git, '..', '..', '..', 'usr', 'bin', 'ln.exe')
    for (const mode of ['sys', 'lnk']) {
      for (const [target, alias] of [['original.txt', mode], ['folder', mode + 'dir']] as const) {
        execFileSync(ln, ['-s', target, alias], {
          cwd, windowsHide: true, env: { ...process.env, MSYS: 'winsymlinks:' + mode },
        })
      }
      expect(check('echo test > ' + mode).behavior).toBe('ask')
      expect(check('touch ' + mode).behavior).toBe('ask')
      expect(check('echo test > ' + mode + 'dir/new.txt').behavior).toBe('ask')
      const denied = checkPathConstraints({ command: 'echo test > ' + mode }, cwd, {
        ...context,
        alwaysDenyRules: { session: ['Edit(//**/' + mode + ')'] },
      })
      expect(denied.behavior).toBe('deny')
    }
    expect(check('echo test > original.txt').behavior).toBe('passthrough')
    expect(check('echo test > new.txt').behavior).toBe('passthrough')
  } finally {
    rmSync(cwd, { recursive: true, force: true })
  }
}, 30000)
