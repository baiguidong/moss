import memoize from 'lodash-es/memoize.js'
import { statSync } from 'node:fs'
import * as pathWin32 from 'path/win32'
import { getCwd } from './cwd.js'
import { logForDebugging } from './debug.js'
import { memoizeWithLRU } from './memoize.js'
import { getPlatform } from './platform.js'

export function sameWindowsShellCwd(current: string, next: string): boolean {
  // Git Bash uppercases the drive. Directory names can still be case-sensitive.
  return current === next || (
    /^[A-Za-z]:[\\/]/.test(current) &&
    current.slice(1) === next.slice(1) &&
    current.charAt(0).toUpperCase() === next.charAt(0).toUpperCase()
  )
}

function isExecutableFile(path: string): boolean {
  try {
    return statSync(path).isFile()
  } catch {
    return false
  }
}

function findInstalledGitBash(): string | undefined {
  for (const root of ['C:\\Program Files\\Git', 'C:\\Program Files (x86)\\Git']) {
    const bash = pathWin32.join(root, 'bin', 'bash.exe')
    if (isExecutableFile(pathWin32.join(root, 'cmd', 'git.exe')) && isExecutableFile(bash)) {
      return bash
    }
  }
  const cwd = pathWin32.resolve(getCwd()).toLowerCase()
  for (const raw of (process.env.PATH ?? '').split(';')) {
    // Only trust an explicit installation path. where.exe also searches
    // the current directory, even if it is not on PATH.
    const entry = raw.replace(/^"(.*)"$/, '$1')
    if (!/^[a-z]:[\\/]/i.test(entry)) continue
    const dir = pathWin32.resolve(entry)
    if (dir.toLowerCase() === cwd) continue
    if (!/^(cmd|bin)$/i.test(pathWin32.basename(dir))) continue
    const bash = pathWin32.join(dir, '..', 'bin', 'bash.exe')
    if (pathWin32.dirname(bash).toLowerCase() === cwd) continue
    if (isExecutableFile(pathWin32.join(dir, 'git.exe')) && isExecutableFile(bash)) {
      return bash
    }
  }
  return undefined
}

/**
 * If Windows, set the SHELL environment variable to git-bash path.
 * This is used by BashTool and Shell.ts for user shell commands.
 * COMSPEC is left unchanged for system process execution.
 */
export function setShellIfWindows(): void {
  if (getPlatform() === 'windows') {
    const gitBashPath = findGitBashPath()
    process.env.SHELL = gitBashPath
    logForDebugging(`Using bash path: "${gitBashPath}"`)
  }
}

/**
 * Find the path where `bash.exe` included with git-bash exists, exiting the process if not found.
 */
export const findGitBashPath = memoize((): string => {
  const configured = process.env.CLAUDE_CODE_GIT_BASH_PATH
  if (configured) {
    if (/^(?:bash|sh)(?:\.exe)?$/i.test(pathWin32.basename(configured)) && isExecutableFile(configured)) {
      return configured
    }
    // biome-ignore lint/suspicious/noConsole:: intentional console output
    console.error(
      'Warning: ignoring CLAUDE_CODE_GIT_BASH_PATH. Expected a path to bash.exe or sh.exe. Searching for Git Bash instead.',
    )
  }

  const bashPath = findInstalledGitBash()
  if (bashPath) return bashPath

  // biome-ignore lint/suspicious/noConsole:: intentional console output
  console.error(
    'Claude Code on Windows requires git-bash (https://git-scm.com/downloads/win). If installed but not in PATH, set environment variable pointing to your bash.exe, similar to: CLAUDE_CODE_GIT_BASH_PATH=C:\\Program Files\\Git\\bin\\bash.exe',
  )
  // eslint-disable-next-line custom-rules/no-process-exit
  process.exit(1)
})

/** Convert a Windows path to a POSIX path using pure JS. */
export const windowsPathToPosixPath = memoizeWithLRU(
  (windowsPath: string): string => {
    // Handle UNC paths: \\server\share -> //server/share
    if (windowsPath.startsWith('\\\\')) {
      return windowsPath.replace(/\\/g, '/')
    }
    // Handle drive letter paths: C:\Users\foo -> /c/Users/foo
    const match = windowsPath.match(/^([A-Za-z]):[/\\]/)
    if (match) {
      const driveLetter = match[1]!.toLowerCase()
      return '/' + driveLetter + windowsPath.slice(2).replace(/\\/g, '/')
    }
    // Already POSIX or relative — just flip slashes
    return windowsPath.replace(/\\/g, '/')
  },
  (p: string) => p,
  500,
)

/** Convert a POSIX path to a Windows path using pure JS. */
export const posixPathToWindowsPath = memoizeWithLRU(
  (posixPath: string): string => {
    // Handle UNC paths: //server/share -> \\server\share
    if (posixPath.startsWith('//')) {
      return posixPath.replace(/\//g, '\\')
    }
    // Handle /cygdrive/c/... format
    const cygdriveMatch = posixPath.match(/^\/cygdrive\/([A-Za-z])(\/|$)/)
    if (cygdriveMatch) {
      const driveLetter = cygdriveMatch[1]!.toUpperCase()
      const rest = posixPath.slice(('/cygdrive/' + cygdriveMatch[1]).length)
      return driveLetter + ':' + (rest || '\\').replace(/\//g, '\\')
    }
    // Handle /c/... format (MSYS2/Git Bash)
    const driveMatch = posixPath.match(/^\/([A-Za-z])(\/|$)/)
    if (driveMatch) {
      const driveLetter = driveMatch[1]!.toUpperCase()
      const rest = posixPath.slice(2)
      return driveLetter + ':' + (rest || '\\').replace(/\//g, '\\')
    }
    // Already Windows or relative — just flip slashes
    return posixPath.replace(/\//g, '\\')
  },
  (p: string) => p,
  500,
)
