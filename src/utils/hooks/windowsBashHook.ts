import { tryParseShellCommand } from '../bash/shellQuote.js'

export function windowsBashHook(command: string): string {
  if (!command.includes('.sh')) return command
  // Inspect only the executable. An argument such as a script name must not
  // cause an explicit interpreter to be passed to Bash as a script.
  const parsed = tryParseShellCommand(command, key => '$' + key)
  const executable = parsed.success ? parsed.tokens[0] : undefined
  return typeof executable === 'string' && executable.endsWith('.sh')
    ? 'bash ' + command
    : command
}
