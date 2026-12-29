import { expect, test } from 'bun:test'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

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
