import type { ValidationError } from './validation.js'

const limit = 10

function singleLine(text: string): string {
  return text.replace(/[\p{Cc}\u2028\u2029]/gu, ' ')
}

export function formatPrintSettingsErrors(errors: readonly ValidationError[]): string {
  const sources = new Map<string, ValidationError[]>()
  for (const error of errors) {
    if (!error.file || error.mcpErrorMetadata || error.severity === 'warning') continue
    const group = sources.get(error.file)
    if (group) group.push(error)
    else sources.set(error.file, [error])
  }

  const lines: string[] = []
  for (const [file, entries] of sources) {
    const rejected = entries.filter(entry => entry.fileRejected)
    const selected = rejected.length ? rejected : entries
    lines.push(rejected.length
      ? 'Settings file did not load. Its hooks, permissions and sandbox settings are inactive.'
      : 'Some settings entries were skipped. The remaining settings still apply.')
    for (const { path, message } of selected.slice(0, limit)) {
      const location = path ? file + ' (' + path + ')' : file
      lines.push('  ' + singleLine(location + ': ' + message))
    }
    if (selected.length > limit) {
      lines.push('  ... and ' + (selected.length - limit) + ' more in ' + singleLine(file))
    }
  }
  if (!lines.length) return ''
  lines.push('Fix the listed settings and restart Moss.', '')
  return lines.join('\n')
}
