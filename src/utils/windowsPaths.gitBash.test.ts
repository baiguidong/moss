import { expect, test } from 'bun:test'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

test.skipIf(process.platform !== 'win32')('Git Bash discovery accepts an absolute PATH entry below cwd but not implicit or relative entries', () => {
  const root = mkdtempSync(join(tmpdir(), 'moss-git-parent-'))
  const cwd = join(root, 'parent')
  const install = join(cwd, 'Portable Git')
  const cmd = join(install, 'cmd')
  const bash = join(install, 'bin', 'bash.exe')
  try {
    mkdirSync(cmd, { recursive: true })
    mkdirSync(join(install, 'bin'))
    mkdirSync(join(root, 'bin'))
    writeFileSync(join(cmd, 'git.exe'), '')
    writeFileSync(bash, '')
    writeFileSync(join(cwd, 'git.exe'), '')
    writeFileSync(join(root, 'bin', 'bash.exe'), '')
    const source = fileURLToPath(new URL('./windowsPaths.ts', import.meta.url))
    const probe = (entry: string) => spawnSync(process.execPath, ['-e', [
      "import { spyOn } from 'bun:test'",
      "import * as fs from 'node:fs'",
      "const stat = fs.statSync",
      "spyOn(fs, 'statSync').mockImplementation((p,...args) => {",
      "  if (String(p).startsWith('C:\\\\Program Files')) throw new Error('not installed')",
      "  return stat(p,...args)",
      "})",
      "const { findGitBashPath } = await import(" + JSON.stringify(source) + ")",
      "console.log(findGitBashPath())",
    ].join('\n')], {
      cwd, windowsHide: true, encoding: 'utf8',
      env: {
        ...process.env,
        CLAUDE_CODE_GIT_BASH_PATH: '',
        PATH: entry + ';' + join(process.env.SystemRoot!, 'System32'),
      },
    })
    const child = probe(cmd)
    expect(child.status, child.stderr).toBe(0)
    expect(child.stdout.trim().toLowerCase()).toBe(bash.toLowerCase())
    for (const entry of ['Portable Git\\cmd', cwd]) {
      const result = probe(entry)
      expect(result.status, result.stderr).toBe(0)
      expect(result.stdout.trim()).toBe('null')
    }
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}, 30000)

test.skipIf(process.platform !== 'win32')('invalid Git Bash overrides warn and fall back to the installed shell', () => {
  const probe = (candidate: string) => spawnSync(process.execPath, ['-e',
    "import { findGitBashPath } from './windowsPaths.ts'; console.log(findGitBashPath())",
  ], {
    cwd: fileURLToPath(new URL('.', import.meta.url)),
    env: { ...process.env, CLAUDE_CODE_GIT_BASH_PATH: candidate },
    encoding: 'utf8',
    windowsHide: true,
  })
  const normal = probe('')
  expect(normal.status, normal.stderr).toBe(0)
  for (const candidate of [process.execPath, join(tmpdir(), 'moss-missing-396', 'bash.exe')]) {
    const result = probe(candidate)
    expect(result.status, result.stderr).toBe(0)
    expect(result.stdout.trim()).toBe(normal.stdout.trim())
    expect(result.stderr).toContain('CLAUDE_CODE_GIT_BASH_PATH')
    expect(result.stderr).not.toContain(candidate)
  }
}, 20000)

test.skipIf(process.platform !== 'win32')('Git Bash accepts both separators in an explicit executable path', () => {
  const root = mkdtempSync(join(tmpdir(), 'Git Bash 中文-'))
  try {
    const exe = join(root, 'bash.exe')
    writeFileSync(exe, '')
    for (const candidate of [exe, exe.replaceAll('\\', '/')]) {
      const child = spawnSync(process.execPath, ['-e',
        "import { findGitBashPath } from './windowsPaths.ts'; console.log(findGitBashPath())",
      ], {
        cwd: fileURLToPath(new URL('.', import.meta.url)),
        env: { ...process.env, CLAUDE_CODE_GIT_BASH_PATH: candidate },
        encoding: 'utf8',
      })
      expect(child.status, child.stderr).toBe(0)
      expect(child.stdout.trim()).toBe(candidate)
    }
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
