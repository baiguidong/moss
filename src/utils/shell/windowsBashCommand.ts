import { randomUUID } from 'node:crypto'

export const windowsBashTooLong =
  'Moss did not run this command because it is too long for Git Bash on Windows. Save it as a script in the workspace and run the script with a short command.'

// Git Bash's launcher can truncate -c before CreateProcess rejects the argv.
// Keep the original shell quoting intact and verify the end before evaluating.
export function prepareWindowsBashCommand(
  command: string,
): { command: string; env: Record<string, string> } | null {
  if (Buffer.byteLength(command) < 7000) return { command, env: {} }
  const key = 'MOSS_BASH_' + randomUUID().replaceAll('-', '')
  const value = command + key
  if (key.length + value.length + 2 > 32767) return null
  return {
    command: [
      `[[ "$${key}" == *${key} ]] || { echo '${windowsBashTooLong}' >&2; exit 1; }`,
      `builtin eval -- 'unset ${key};' "\${${key}%${key}}"`,
    ].join('\n'),
    env: { [key]: value },
  }
}
