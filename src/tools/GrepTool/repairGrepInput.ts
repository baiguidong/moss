// Accept only the unambiguous alternate spellings that a model can send
// in place of Grep's public parameters. The caller validates the repaired
// copy against the usual schema and keeps the original in conversation history.
export function repairGrepInput(input: Record<string, unknown>) {
  const notes: string[] = []
  const { file_path: filePath, '-l': list, '-c': count, '-r': recursive, ...args } = input
  const flags = [list, count, recursive].filter(value => value !== undefined)
  if (filePath !== undefined) {
    if (typeof filePath !== 'string' || filePath.length === 0) return
    const reason = args.path === undefined
      ? '`file_path` was read as `path`.'
      : '`file_path` repeated `path` and was ignored.'
    if (args.path !== undefined && args.path !== filePath) return
    args.path = filePath
    notes.push("Grep's parameter for where to search is named `path`. " + reason)
  }
  if (flags.some(value => value !== true && value !== 'true')) return
  if (list && count) return

  if (list || count) {
    const flag = list ? '-l' : '-c'
    const mode = list ? 'files_with_matches' : 'count'
    if (args.output_mode === undefined) {
      args.output_mode = mode
      notes.push(`\`${flag}\` is not a Grep parameter and was read as \`output_mode: "${mode}"\`.`)
    } else if (args.output_mode === mode) {
      notes.push(`\`${flag}\` repeated \`output_mode\` and was ignored.`)
    } else {
      return
    }
  }
  if (recursive) notes.push('`-r` was ignored: Grep always searches a directory recursively.')
  if (!notes.length) return
  return { input: args, note: 'Note: ' + notes.join(' ') }
}
