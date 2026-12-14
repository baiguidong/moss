// Accept only the unambiguous command-line spellings that a model can send
// in place of Grep's public parameters. The caller validates the repaired
// copy against the usual schema and keeps the original in conversation history.
export function repairGrepCommandFlags(input: Record<string, unknown>) {
  const notes: string[] = []
  const { '-l': list, '-c': count, '-r': recursive, ...args } = input
  const flags = [list, count, recursive].filter(value => value !== undefined)
  if (!flags.length || flags.some(value => value !== true && value !== 'true')) return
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
  return { input: args, note: 'Note: ' + notes.join(' ') }
}
