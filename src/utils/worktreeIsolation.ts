import { basename } from 'node:path'
import { parseForSecurityFromAst, type SimpleCommand } from './bash/ast.js'
import { parseCommandRaw } from './bash/parser.js'
import { getPathsForPermissionCheck } from './fsOperations.js'
import { expandPath } from './path.js'
import { pathInWorkingPath } from './permissions/filesystem.js'

type Target = { file: string } | { command: string }
const gitEnv = new Set(['GIT_DIR', 'GIT_WORK_TREE'])

// Git resolves successive -C arguments relative to one another. Directory
// options and environment paths are relative to the final Git cwd.
function gitTargets({ argv, envVars }: SimpleCommand, cwd: string): string[] {
  const paths = envVars.filter(v => gitEnv.has(v.name)).map(v => v.value)
  let i = 0
  while (['env', 'command', 'exec', 'time'].includes(basename(argv[i] ?? ''))) {
    i++
    while (i < argv.length) {
      const arg = argv[i]!
      const eq = arg.indexOf('=')
      if (eq > 0 && gitEnv.has(arg.slice(0, eq))) paths.push(arg.slice(eq + 1))
      else if (eq < 1 && !arg.startsWith('-')) break
      i++
    }
  }
  if (!/^git(?:\.exe)?$/i.test(basename(argv[i++] ?? ''))) return []
  for (; i < argv.length; i++) {
    const arg = argv[i]!
    if (!arg.startsWith('-') || arg === '--') break
    if (arg === '-c' || arg === '--config-env') {
      i++
    } else if (arg.startsWith('-C')) {
      const dir = arg.slice(2) || argv[++i]
      if (dir) cwd = expandPath(dir, cwd)
    } else if (arg === '--git-dir' || arg === '--work-tree') {
      const path = argv[++i]
      if (path) paths.push(path)
    } else if (/^--(?:git-dir|work-tree)=/.test(arg)) {
      paths.push(arg.slice(arg.indexOf('=') + 1))
    }
  }
  return [cwd, ...paths.filter(Boolean).map(path => expandPath(path, cwd))]
}

export async function checkWorktreeTarget(
  root: string,
  shared: string,
  cwd: string,
  target: Target,
): Promise<void> {
  const outside = (path: string) => getPathsForPermissionCheck(path).some(
    p => pathInWorkingPath(p, shared) && !pathInWorkingPath(p, root),
  )
  if ('file' in target) {
    if (outside(expandPath(target.file, cwd))) {
      throw new Error('This session is isolated in a worktree. Edit the worktree copy instead of the shared checkout.')
    }
    return
  }
  if (!/\bgit\b/i.test(target.command)) return
  const ast = await parseCommandRaw(target.command, true)
  const parsed = ast && parseForSecurityFromAst(target.command, ast)
  if (parsed?.kind !== 'simple') {
    if (/(?:\bGIT_(?:DIR|WORK_TREE)=|--(?:git-dir|work-tree)\b|\s-C|\bcd\s)/.test(target.command)) {
      throw new Error('Cannot verify the Git directory in this worktree. Run Git directly from the worktree.')
    }
    return
  }
  for (const command of parsed.commands) {
    if (command.argv[0] === 'cd') {
      const dir = command.argv.at(-1)
      if (dir && dir !== 'cd') cwd = expandPath(dir, cwd)
    } else if (gitTargets(command, cwd).some(outside)) {
      throw new Error('This session is isolated in a worktree. Run Git in that worktree instead of the shared checkout.')
    }
  }
}
