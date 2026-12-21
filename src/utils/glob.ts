import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'path'
import picomatch from 'picomatch'
import type { ToolPermissionContext } from '../Tool.js'
import { getCwd } from './cwd.js'
import { isEnvTruthy } from './envUtils.js'
import { getFsImplementation, safeResolvePath } from './fsOperations.js'
import {
  getFileReadIgnorePatterns,
  normalizePatternsToPath,
} from './permissions/filesystem.js'
import { getPlatform } from './platform.js'
import { searchForTool } from './ripgrep.js'

// Translate the fixed directory prefix of each deny rule into the path
// ripgrep will see. Resolve directories once per search, never per result.
export function searchIgnorePatterns(
  rules: Map<string | null, string[]>,
  searchDir: string,
  globRoot = searchDir,
): string[] {
  if (!rules.size) return []
  const result = new Set(normalizePatternsToPath(rules, globRoot))
  const directories = new Map<string, string>()
  const canonical = (path: string) => {
    let value = directories.get(path)
    if (value === undefined) {
      value = safeResolvePath(getFsImplementation(), path).resolvedPath
      directories.set(path, value)
    }
    return value
  }
  const base = canonical(searchDir)
  const add = (directory: string, suffix: string[]) => {
    const local = relative(globRoot, directory)
      .split(sep).join('/').replace(/[?*{}[\]\\]/g, '\\$&')
    result.add('/' + (local ? local + '/' : '') + suffix.join('/'))
  }
  for (const [root, patterns] of rules) {
    for (const pattern of patterns) {
      const parts = pattern.replace(/^\//, '').split('/')
      const firstGlob = parts.findIndex(part => /[?*{}[\]\\]/.test(part))
      const split = firstGlob < 0 ? parts.length - 1 : firstGlob
      if (root === null && parts.length === 1) continue
      const prefix = resolve(root ?? getCwd(), parts.slice(0, split).join('/'))
      const within = relative(base, canonical(prefix))
      if (isAbsolute(within)) continue
      if (within !== '..' && !within.startsWith('..' + sep)) {
        add(join(searchDir, within), parts.slice(split))
        continue
      }
      // A wildcard may already cover part of the search directory. Keep a
      // trailing globstar active for descendants of the current directory.
      const fromPrefix = relative(canonical(prefix), base)
      if (fromPrefix === '..' || fromPrefix.startsWith('..' + sep)) continue
      const subdir = fromPrefix.split(sep).join('/')
      for (let end = split + 1; end < parts.length; end++) {
        if (picomatch.isMatch(subdir, parts.slice(split, end).join('/'), { dot: true })) {
          add(searchDir, parts.slice(parts[end - 1] === '**' ? end - 1 : end))
        }
      }
    }
  }
  return [...result]
}

// ripgrep treats a leading slash as relative to its working directory.
export function anchorDotGlob(pattern: string): string {
  return pattern.replace(/^(!?)(?:\.\/)+/, '$1/')
}

export function splitGrepGlobs(input: string): string[] {
  const patterns: string[] = []
  for (const word of input.split(/\s+/)) {
    let depth = 0
    let start = 0
    for (let i = 0; i <= word.length; i++) {
      const char = word[i]
      if (char === '{') depth++
      if (char === '}' && depth > 0) depth--
      if (i === word.length || (char === ',' && !depth)) {
        if (i > start) patterns.push(anchorDotGlob(word.slice(start, i)))
        start = i + 1
      }
    }
  }
  return patterns
}

/**
 * Extracts the static base directory from a glob pattern.
 * The base directory is everything before the first glob special character (* ? [ {).
 * Returns the directory portion and the remaining relative pattern.
 */
export function extractGlobBaseDirectory(pattern: string): {
  baseDir: string
  relativePattern: string
} {
  // Find the first glob special character: *, ?, [, {
  const globChars = /[*?[{]/
  const match = pattern.match(globChars)

  if (!match || match.index === undefined) {
    // No glob characters - this is a literal path
    // Return the directory portion and filename as pattern
    const dir = dirname(pattern)
    const file = basename(pattern)
    return { baseDir: dir, relativePattern: file }
  }

  // Get everything before the first glob character
  const staticPrefix = pattern.slice(0, match.index)

  // Find the last path separator in the static prefix
  const lastSepIndex = Math.max(
    staticPrefix.lastIndexOf('/'),
    staticPrefix.lastIndexOf(sep),
  )

  if (lastSepIndex === -1) {
    // No path separator before the glob - pattern is relative to cwd
    return { baseDir: '', relativePattern: pattern }
  }

  let baseDir = staticPrefix.slice(0, lastSepIndex)
  const relativePattern = pattern.slice(lastSepIndex + 1)

  // Handle root directory patterns (e.g., /*.txt on Unix or C:/*.txt on Windows)
  // When lastSepIndex is 0, baseDir is empty but we need to use '/' as the root
  if (baseDir === '' && lastSepIndex === 0) {
    baseDir = '/'
  }

  // Handle Windows drive root paths (e.g., C:/*.txt)
  // 'C:' means "current directory on drive C" (relative), not root
  // We need 'C:/' or 'C:\' for the actual drive root
  if (getPlatform() === 'windows' && /^[A-Za-z]:$/.test(baseDir)) {
    baseDir = baseDir + sep
  }

  return { baseDir, relativePattern }
}

export async function glob(
  filePattern: string,
  cwd: string,
  { limit, offset }: { limit: number; offset: number },
  abortSignal: AbortSignal,
  toolPermissionContext: ToolPermissionContext,
): Promise<{ files: string[]; truncated: boolean; totalMatches: number; countIsComplete: boolean }> {
  let searchDir = cwd
  let searchPattern = filePattern

  // Handle absolute paths by extracting the base directory and converting to relative pattern
  // ripgrep's --glob flag only works with relative patterns
  if (isAbsolute(filePattern)) {
    const { baseDir, relativePattern } = extractGlobBaseDirectory(filePattern)
    if (baseDir) {
      searchDir = baseDir
      searchPattern = relativePattern
    }
  }

  const ignorePatterns = searchIgnorePatterns(
    getFileReadIgnorePatterns(toolPermissionContext),
    searchDir,
  )

  // Use ripgrep for better memory performance
  // --files: list files instead of searching content
  // --glob: filter by pattern
  // --sort=modified: sort by modification time (oldest first)
  // --no-ignore: don't respect .gitignore (default true, set CLAUDE_CODE_GLOB_NO_IGNORE=false to respect .gitignore)
  // --hidden: include hidden files (default true, set CLAUDE_CODE_GLOB_HIDDEN=false to exclude)
  // Note: use || instead of ?? to treat empty string as unset (defaulting to true)
  const noIgnore = isEnvTruthy(process.env.CLAUDE_CODE_GLOB_NO_IGNORE || 'true')
  const hidden = isEnvTruthy(process.env.CLAUDE_CODE_GLOB_HIDDEN || 'true')
  const args = [
    '--files',
    '--glob',
    anchorDotGlob(searchPattern),
    '--sort=modified',
    ...(noIgnore ? ['--no-ignore'] : []),
    ...(hidden ? ['--hidden'] : []),
  ]

  // Add ignore patterns
  for (const pattern of ignorePatterns) {
    args.push('--glob', `!${pattern}`)
  }

  const { results: allPaths, countIsComplete } = await searchForTool(args, '.', abortSignal, searchDir)

  // ripgrep returns relative paths, convert to absolute
  const absolutePaths = allPaths.map(p =>
    isAbsolute(p) ? p : join(searchDir, p),
  )

  const truncated = absolutePaths.length > offset + limit
  const files = absolutePaths.slice(offset, offset + limit)

  return { files, truncated, totalMatches: absolutePaths.length, countIsComplete }
}
