/**
 * Command semantics configuration for interpreting exit codes in different contexts.
 *
 * Many commands use exit codes to convey information other than just success/failure.
 * For example, grep returns 1 when no matches are found, which is not an error condition.
 */

import { getParserModule } from '../../utils/bash/bashParser.js'
import { splitCommand_DEPRECATED } from '../../utils/bash/commands.js'
import { tryParseShellCommand } from '../../utils/bash/shellQuote.js'

/** Only infer a nested instruction source from an unambiguous single-file view. */
export function singleFileView(command: string): string | undefined {
  if (!/^\s*(cat|head|tail|grep|sed)\s/.test(command) || /[\r\n$`]/.test(command)) return
  const parsed = tryParseShellCommand(command)
  if (!parsed.success || !parsed.tokens.every(token => typeof token === 'string')) return
  const [program, ...args] = parsed.tokens
  const file = args.pop()
  if (!file || file.startsWith('-') || /[{}]/.test(file)) return
  if (args.at(-1) === '--') args.pop()
  switch (program) {
    case 'cat':
      if (args.every(arg => /^-[benstuvAET]+$/.test(arg))) return file
      break
    case 'head':
    case 'tail':
      if (!args.length ||
          (args.length === 1 && /^-(?:[nc])?\d+$/.test(args[0]!)) ||
          (args.length === 2 && /^-[nc]$/.test(args[0]!) && /^[+-]?\d+$/.test(args[1]!))) return file
      break
    case 'sed':
      if (args.length === 2 && args[0] === '-n' && /^\d+(?:,\d+)?p$/.test(args[1]!)) return file
      break
    case 'grep': {
      const pattern = args.pop()
      if (pattern !== undefined && !pattern.startsWith('-') &&
          args.every(arg => /^-[iEnFvwx]+$/.test(arg))) return file
      break
    }
  }
}

export type CommandSemantic = (
  exitCode: number,
  stdout: string,
  stderr: string,
) => {
  isError: boolean
  message?: string
}

/**
 * Default semantic: treat only 0 as success, everything else as error
 */
const DEFAULT_SEMANTIC: CommandSemantic = (exitCode, _stdout, _stderr) => ({
  isError: exitCode !== 0,
  message:
    exitCode !== 0 ? `Command failed with exit code ${exitCode}` : undefined,
})

/**
 * Command-specific semantics
 */
const COMMAND_SEMANTICS: Map<string, CommandSemantic> = new Map([
  // grep: 0=matches found, 1=no matches, 2+=error
  [
    'grep',
    (exitCode, _stdout, _stderr) => ({
      isError: exitCode >= 2,
      message: exitCode === 1 ? 'No matches found' : undefined,
    }),
  ],

  // ripgrep has same semantics as grep
  [
    'rg',
    (exitCode, _stdout, _stderr) => ({
      isError: exitCode >= 2,
      message: exitCode === 1 ? 'No matches found' : undefined,
    }),
  ],

  // find: 0=success, 1=partial success (some dirs inaccessible), 2+=error
  [
    'find',
    (exitCode, _stdout, _stderr) => ({
      isError: exitCode >= 2,
      message:
        exitCode === 1 ? 'Some directories were inaccessible' : undefined,
    }),
  ],

  // diff: 0=no differences, 1=differences found, 2+=error
  [
    'diff',
    (exitCode, _stdout, _stderr) => ({
      isError: exitCode >= 2,
      message: exitCode === 1 ? 'Files differ' : undefined,
    }),
  ],

  // test/[: 0=condition true, 1=condition false, 2+=error
  [
    'test',
    (exitCode, _stdout, _stderr) => ({
      isError: exitCode >= 2,
      message: exitCode === 1 ? 'Condition is false' : undefined,
    }),
  ],

  // [ is an alias for test
  [
    '[',
    (exitCode, _stdout, _stderr) => ({
      isError: exitCode >= 2,
      message: exitCode === 1 ? 'Condition is false' : undefined,
    }),
  ],

  // wc, head, tail, cat, etc.: these typically only fail on real errors
  // so we use default semantics
])

// Preserve the spelling of assignment values: the legacy command splitter unescapes
// backslashes and can split unquoted glob characters into separate segments.
function commandAfterAssignments(command: string): string | undefined {
  if (!/(?:^|[\s;|&])[A-Za-z_]\w*=/.test(command)) return undefined
  let node = getParserModule()?.parse(command)
  let conditional = false
  while (node) {
    if (node.type === 'command') {
      const assignments = node.children.filter(child => child.type === 'variable_assignment')
      if (!assignments.length) return undefined
      if (conditional || assignments.some(child => /['"\\$\x60]/.test(child.text))) return ''
      const nameIndex = node.children.findIndex(child => child.type === 'command_name')
      return nameIndex < 0 ? '' : node.children.slice(nameIndex).map(child => child.text).join(' ')
    }
    if (node.type === 'list') conditional = node.children.at(-2)?.type === '&&'
    if (node.type === 'redirected_statement') node = node.children[0]
    else if (node.type === 'program' || node.type === 'list' || node.type === 'pipeline') {
      node = node.children.filter(child => ![';', '&', 'comment'].includes(child.type)).at(-1)
    } else return undefined
  }
  return undefined
}

// Only interpret the exit status here. Execution and permission checks use the original command.
function getCommandSemantic(command: string): CommandSemantic {
  const last = commandAfterAssignments(command) ?? splitCommand_DEPRECATED(command).at(-1) ?? command
  const [base, ...args] = last.trim().split(/\s+/)
  if (base === 'git') {
    // Skip global Git options with their values so an argument named "diff"
    // (for example, a config key) cannot be mistaken for the subcommand.
    let i = 0
    while (i < args.length && args[i]!.startsWith('-')) {
      const opt = args[i++]!
      if (['-c', '-C', '--git-dir', '--work-tree', '--namespace', '--super-prefix', '--config-env'].includes(opt)) i++
    }
    if (args[i] === 'diff') return COMMAND_SEMANTICS.get('diff')!
  }
  return COMMAND_SEMANTICS.get(base ?? '') ?? DEFAULT_SEMANTIC
}

/**
 * Interpret command result based on semantic rules
 */
export function interpretCommandResult(
  command: string,
  exitCode: number,
  stdout: string,
  stderr: string,
  exitSignal?: NodeJS.Signals,
): {
  isError: boolean
  message?: string
} {
  if (exitSignal === 'SIGKILL') return { isError: true }
  const semantic = getCommandSemantic(command)
  const result = semantic(exitCode, stdout, stderr)

  return {
    isError: result.isError,
    message: result.message,
  }
}
