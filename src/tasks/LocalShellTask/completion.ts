import { interpretCommandResult } from '../../tools/BashTool/commandSemantics.js'
import type { ExecResult } from '../../utils/ShellCommand.js'

export function shellCompletion(command: string, result: ExecResult): {
  status: 'completed' | 'failed'
  reason?: string
} {
  if (result.interrupted || result.preSpawnError) return { status: 'failed' }
  if (result.code === 0) return { status: 'completed' }
  if (result.code !== 1) return { status: 'failed' }
  const { isError, message } = interpretCommandResult(
    command, result.code, result.stdout, result.stderr, result.exitSignal,
  )
  return isError ? { status: 'failed' } : { status: 'completed', reason: message }
}
