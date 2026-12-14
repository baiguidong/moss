import { basename, dirname, join } from 'path'
import { getErrnoCode } from './errors.js'
import { getFsImplementation } from './fsOperations.js'
import { safeParseJSON } from './json.js'

const maxBackupBytes = 8 * 1024 * 1024
export const blankConfigContent = /^[\s\0]*$/
const stateKeys = ['numStartups', 'hasCompletedOnboarding', 'mcpServers', 'projects']

function missingPath(error: unknown): boolean {
  const code = getErrnoCode(error)
  return code === 'ENOENT' || code === 'ENOTDIR'
}

function readCandidate(file: string): string | undefined {
  const fs = getFsImplementation()
  try {
    const stats = fs.statSync(file)
    if (!stats.isFile() || stats.size === 0) return ''
    const { buffer, bytesRead } = fs.readSync(file, { length: Math.min(stats.size, maxBackupBytes) })
    return buffer.toString('utf8', 0, bytesRead)
  } catch (error) {
    return missingPath(error) ? '' : undefined
  }
}

function chooseBackup(newestFirst: string[]): string | undefined {
  let account: string | undefined
  let nonempty: string | undefined
  let lastResort: string | undefined
  for (const path of newestFirst) {
    const text = readCandidate(path)
    if (text !== undefined && blankConfigContent.test(text)) continue
    // A bounded prefix may stop in the middle of otherwise valid JSON.
    if (text !== undefined && Buffer.byteLength(text) >= maxBackupBytes) return path
    const config = safeParseJSON(text, false)
    if (config === null || typeof config !== 'object' || Array.isArray(config)) {
      lastResort ??= path
      continue
    }
    const settings = config as Record<string, unknown>
    if (stateKeys.some(key => {
      const value = settings[key]
      return value !== null && typeof value === 'object' ? Object.keys(value).length > 0 : Boolean(value)
    })) return path
    if (Object.hasOwn(config, 'oauthAccount')) account ??= path
    if (Object.keys(config).length > 0) nonempty ??= path
  }
  return account ?? nonempty ?? lastResort
}

/** Null means both directories were checked. Undefined means a listing failed. */
export function findConfigBackup(file: string, backupDir: string): string | null | undefined {
  const prefix = basename(file) + '.backup.'
  let listingFailed = false
  for (const directory of [backupDir, dirname(file)]) {
    try {
      const candidates = getFsImplementation().readdirStringSync(directory)
        .filter(name => name.startsWith(prefix) && /^\d+$/.test(name.slice(prefix.length)))
        .sort().reverse().map(name => join(directory, name))
      if (directory === dirname(file)) candidates.push(file + '.backup')
      const selected = chooseBackup(candidates)
      if (selected) return selected
    } catch (error) {
      if (!missingPath(error)) listingFailed = true
    }
  }
  return listingFailed ? undefined : null
}
