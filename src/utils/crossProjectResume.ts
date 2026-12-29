import { getOriginalCwd } from '../bootstrap/state.js'
import type { LogOption } from '../types/logs.js'
import { quote } from './bash/shellQuote.js'
import { getSessionIdFromLog } from './sessionStorage.js'
import { sameWindowsShellCwd } from './windowsPaths.js'

function powerShellLiteral(value: string): string {
  // PowerShell also treats typographic single quotes as string delimiters.
  return "'" + value.replace(/['\u2018-\u201b]/g, "'$&") + "'"
}

export type CrossProjectResumeResult =
  | {
      isCrossProject: false
    }
  | {
      isCrossProject: true
      isSameRepoWorktree: true
      projectPath: string
    }
  | {
      isCrossProject: true
      isSameRepoWorktree: false
      command: string
      projectPath: string
    }

/**
 * Check if a log is from a different project directory and determine
 * whether it's a related worktree or a completely different project.
 *
 * For same-repo worktrees, we can resume directly without requiring cd.
 * For different projects, we generate the cd command.
 */
export function checkCrossProjectResume(
  log: LogOption,
  showAllProjects: boolean,
  _worktreePaths: string[],
): CrossProjectResumeResult {
  const currentCwd = getOriginalCwd()

  if (!showAllProjects || !log.projectPath || log.projectPath === currentCwd) {
    return { isCrossProject: false }
  }
  if (
    process.platform === 'win32' &&
    sameWindowsShellCwd(
      currentCwd.replaceAll('/', '\\'),
      log.projectPath.replaceAll('/', '\\'),
    )
  ) {
    return { isCrossProject: false }
  }

  const sessionId = getSessionIdFromLog(log)
  const command = process.platform === 'win32'
    ? `Set-Location -LiteralPath ${powerShellLiteral(log.projectPath)}; if ($?) { claude --resume ${powerShellLiteral(String(sessionId))} }`
    : `cd ${quote([log.projectPath])} && claude --resume ${sessionId}`
  return {
    isCrossProject: true,
    isSameRepoWorktree: false,
    command,
    projectPath: log.projectPath,
  }
}
