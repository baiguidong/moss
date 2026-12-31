// PowerShell treats a quoted executable as a string expression. Only adapt
// literal command lines inherited from the default Windows hook shell.
export function windowsPowerShellHook(command: string): string {
  const match = /^("[^"$`\r\n]+"|'[^'\r\n]+')((?:[ \t]+(?:"[^"$`\r\n]*"|'[^'\r\n]*'))*)$/.exec(command.trim())
  if (!match) return command
  const executable = match[1]!.slice(1, -1)
  if (!/\.(exe|cmd|bat|ps1)$/i.test(executable) &&
    !(match[2] && /^(node|bun|python3?|pwsh|powershell)$/i.test(executable))) {
    return command
  }
  return '& ' + command.trim()
}
