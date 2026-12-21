// CLAUDE_CODE_SHELL_PREFIX accepts a single command line, not an argv array.
export function mcpShellCommand(command: string, args: string[]): string {
  return [command, ...args].map(value =>
    /^[A-Za-z0-9_./:@%+,-]+$/.test(value)
      ? value
      : "'" + value.replaceAll("'", `'"'"'`) + "'",
  ).join(' ')
}
