import stripAnsi from 'strip-ansi'

export function hookFailureText(stderr: string, expanded = false): string {
  const text = stripAnsi(stderr).trim().replace(/^Failed with non-blocking status code:\s*/, '')
  if (text === 'No stderr output') return ''
  if (expanded) return text.slice(0, 10_000)

  // Node starts with a source excerpt and Python starts with the traceback.
  const lines = text.split(/\r?\n/)
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i]!
    if (/^[\w.]*(?:Error|Exception)(?: \[[^\]]+\])?:/.test(line)) {
      return line.slice(0, 500)
    }
  }
  return (lines[0] ?? '').slice(0, 500)
}
