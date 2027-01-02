import { isEnvTruthy } from './envUtils.js'

/** Return the user-facing error for Perforce-managed read-only files. */
export function getPerforceReadonlyMessage(
  filePath: string,
  mode: number,
): string | undefined {
  if (!isEnvTruthy(process.env.CLAUDE_CODE_PERFORCE_MODE)) return undefined
  if ((mode & 0o222) !== 0) return undefined
  return `${filePath} is read-only. Run \`p4 edit ${filePath}\` before editing it.`
}
