import ignore from 'ignore'
import { homedir } from 'os'
import { isAbsolute, relative, sep } from 'path'
import { getCwd } from '../cwd.js'
import { expandPath } from '../path.js'
import { matchWildcardPattern } from '../permissions/shellRuleMatching.js'

function matchesWithin(root: string, file: string, pattern: string): boolean {
  const path = relative(root, file)
  if (!path || isAbsolute(path) || path === '..' || path.startsWith('..' + sep)) {
    return false
  }
  // Keep the /** suffix: removing it makes a single directory match at any depth.
  return ignore().add(pattern).ignores(path.split(sep).join('/'))
}

export function prepareFileHookMatcher(filePath: string, cwd = getCwd()) {
  const file = expandPath(filePath, cwd)
  return (pattern: string): boolean => {
    if (matchWildcardPattern(pattern, file)) return true
    if (pattern.startsWith('~/')) {
      return matchesWithin(homedir(), file, pattern.slice(1))
    }
    if (pattern.startsWith('//')) {
      return matchWildcardPattern(pattern.slice(1), file)
    }
    return matchesWithin(cwd, file, pattern.replace(/^\.\//, ''))
  }
}
