import type { ValidationError } from './validation.js'

const limit = 10

function singleLine(text: string): string {
  return text.replace(/[\p{Cc}\u2028\u2029]/gu, ' ')
}

export function formatRestrictedModelWarning(requested: string, resolved: string): string {
  return singleLine(`Model "${requested}" is restricted by your organization's settings. Using ${resolved} instead.`) + '\n'
}

export function formatPrintSettingsErrors(errors: readonly ValidationError[]): string {
  const sources = new Map<string, ValidationError[]>()
  for (const error of errors) {
    if (!error.file || error.mcpErrorMetadata) continue
    if (error.severity === 'warning' && !error.ruleWarning && !error.depthWarning && !error.managedSettingWarning) continue
    const group = sources.get(error.file)
    if (group) group.push(error)
    else sources.set(error.file, [error])
  }

  const lines: string[] = []
  for (const [file, entries] of sources) {
    const rejected = entries.filter(entry => entry.fileRejected)
    if (!rejected.length) {
      for (const entry of entries) {
        if (entry.ruleWarning || entry.managedSettingWarning) {
          lines.push(singleLine('Warning in ' + file + ' (' + entry.path + '): ' + entry.message))
        }
      }
    }
    const selected = rejected.length ? rejected : entries.filter(entry => !entry.ruleWarning && !entry.managedSettingWarning)
    if (!selected.length) continue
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
  if (errors.some(error => error.file && !error.mcpErrorMetadata && error.severity !== 'warning')) {
    lines.push('Fix the listed settings and restart Moss.')
  }
  lines.push('')
  return lines.join('\n')
}
