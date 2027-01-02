/** Return whether the current process was explicitly launched with a debugger. */
export function hasExplicitDebugFlag(
  execArgv: readonly string[],
  isBun: boolean,
): boolean {
  return execArgv.some(arg =>
    isBun
      ? /--inspect(-brk)?/.test(arg)
      : /--inspect(-brk)?|--debug(-brk)?/.test(arg),
  )
}
