import { execa } from 'execa'
import { statSync } from 'node:fs'
import { extname, resolve } from 'node:path'
import { execSync_DEPRECATED } from './execSyncWrapper.js'

async function whichNodeAsync(command: string): Promise<string | null> {
  if (process.platform === 'win32') {
    // On Windows, use where.exe and return the first result
    const result = await execa(`where.exe ${command}`, {
      shell: true,
      stderr: 'ignore',
      reject: false,
    })
    if (result.exitCode !== 0 || !result.stdout) {
      return null
    }
    // where.exe returns multiple paths separated by newlines, return the first
    return result.stdout.trim().split(/\r?\n/)[0] || null
  }

  // On POSIX systems (macOS, Linux, WSL), use which
  // Cross-platform safe: Windows is handled above
  // eslint-disable-next-line custom-rules/no-cross-platform-process-issues
  const result = await execa(`which ${command}`, {
    shell: true,
    stderr: 'ignore',
    reject: false,
  })
  if (result.exitCode !== 0 || !result.stdout) {
    return null
  }
  return result.stdout.trim()
}

// Repeated negative lookups must not start a shell or cache a stale miss.
export function findWindowsCommandSync(
  command: string,
  searchPath = process.env.PATH ?? '',
  pathExt = process.env.PATHEXT || '.COM;.EXE;.BAT;.CMD',
): string | null {
  if (!command) return null
  const extensions = pathExt.split(';').filter(ext => /^\.[\w-]+$/.test(ext))
  const names = extname(command) ? [command] : extensions.map(ext => command + ext)
  const explicit = /[\\/:]/.test(command)
  const directories = explicit ? [''] : searchPath.split(';').filter(Boolean)
  for (const entry of directories) {
    const directory = entry.replace(/^"(.*)"$/, '$1')
    if (!explicit && !directory) continue
    for (const name of names) {
      const candidate = resolve(directory, name)
      try {
        if (statSync(candidate, { throwIfNoEntry: false })?.isFile()) return candidate
      } catch {
        // A PATH entry can be inaccessible to the current account.
      }
    }
  }
  return null
}

function whichNodeSync(command: string): string | null {
  if (process.platform === 'win32') {
    return findWindowsCommandSync(command)
  }

  try {
    const result = execSync_DEPRECATED(`which ${command}`, {
      encoding: 'utf-8',
      stdio: ['ignore', 'pipe', 'ignore'],
    })
    return result.toString().trim() || null
  } catch {
    return null
  }
}

const bunWhich =
  typeof Bun !== 'undefined' && typeof Bun.which === 'function'
    ? Bun.which
    : null

/**
 * Finds the full path to a command executable.
 * Uses Bun.which when running in Bun (fast, no process spawn),
 * otherwise spawns the platform-appropriate command.
 *
 * @param command - The command name to look up
 * @returns The full path to the command, or null if not found
 */
export const which: (command: string) => Promise<string | null> = bunWhich
  ? async command => bunWhich(command)
  : whichNodeAsync

/**
 * Synchronous version of `which`.
 *
 * @param command - The command name to look up
 * @returns The full path to the command, or null if not found
 */
export const whichSync: (command: string) => string | null =
  bunWhich ?? whichNodeSync
