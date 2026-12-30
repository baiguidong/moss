import { closeSync, lstatSync, openSync, readSync } from 'node:fs'
import { dirname } from 'node:path'
import { hasUncOrDevicePrefix } from '../../utils/uncPath.js'

const systemLink = Buffer.from('!<symlink>')
const shortcut = Buffer.from('4c0000000114020000000000c000000000000046', 'hex')

function hasLinkHeader(path: string, size: number): boolean {
  if (size < systemLink.length) return false
  const fd = openSync(path, 'r')
  try {
    const header = Buffer.alloc(shortcut.length)
    const bytes = readSync(fd, header, 0, header.length, 0)
    return (bytes >= systemLink.length && header.subarray(0, systemLink.length).equals(systemLink)) ||
      (bytes === shortcut.length && header.equals(shortcut))
  } finally {
    closeSync(fd)
  }
}

// Git Bash can interpret a regular file as a link, or resolve "name" to
// "name.lnk". Both cases are invisible to native realpath checks.
export function findGitBashLink(path: string): string | undefined {
  if (process.platform !== 'win32' || hasUncOrDevicePrefix(path)) return
  let current = path
  while (current !== dirname(current)) {
    try {
      const stat = lstatSync(current, { throwIfNoEntry: false })
      if (stat?.isDirectory()) return
      if (stat?.isFile() && hasLinkHeader(current, stat.size)) return current
      if (!stat) {
        const alias = current + '.lnk'
        const link = lstatSync(alias, { throwIfNoEntry: false })
        if (link?.isFile() && hasLinkHeader(alias, link.size)) return alias
      }
    } catch {
      // An unreadable component cannot be ruled out as a link.
      return current
    }
    current = dirname(current)
  }
}
