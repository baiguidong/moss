export function interactiveInputError(
  platform: NodeJS.Platform,
  interactive: boolean,
  stdinIsTTY: boolean | undefined,
): string | undefined {
  // Windows has no /dev/tty fallback for Ink when stdin is redirected.
  if (platform === 'win32' && interactive && !stdinIsTTY) {
    return 'Moss needs keyboard input for interactive mode, but stdin is piped or redirected.\n' +
      'Start moss directly in a terminal or use moss -p to read a prompt from stdin.\n'
  }
}
