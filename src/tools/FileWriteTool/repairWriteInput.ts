// Called after strict parsing fails. The caller validates the full repaired
// input before publishing the canonical arguments to permissions and hooks.
export function repairWriteInput(input: Record<string, unknown>) {
  const args = { ...input }
  const notes: string[] = []
  if (!Object.hasOwn(args, 'file_path') && typeof args.path === 'string') {
    args.file_path = args.path
    delete args.path
    notes.push('`path` was read as `file_path`.')
  }

  const contentAliases = ['file_text', 'file_content'].filter(key => Object.hasOwn(args, key))
  const [alias] = contentAliases
  if (contentAliases.length === 1 && alias !== undefined &&
      !Object.hasOwn(args, 'content') && typeof args[alias] === 'string') {
    args.content = args[alias]
    delete args[alias]
    notes.push(`\`${alias}\` was read as \`content\`.`)
  }

  if (Object.hasOwn(args, 'description')) {
    delete args.description
    notes.push('`description` was ignored.')
  }
  if (args.command === 'create') {
    delete args.command
    notes.push('`command` was ignored.')
  }
  // These additional spellings can only repeat an existing canonical value.
  // Keep conflicts in the input so the strict schema reports them.
  const repeatedAliases = {
    file_path: ['path', 'file'],
    content: ['file_text', 'file_content', 'new_text', 'body', 'text', 'contents'],
  } as const
  for (const [key, aliases] of Object.entries(repeatedAliases)) {
    if (typeof args[key] !== 'string') continue
    for (const alias of aliases) {
      if (args[alias] !== args[key]) continue
      delete args[alias]
      notes.push(`\`${alias}\` repeated \`${key}\` and was ignored.`)
    }
  }
  if (!notes.length) return
  return { input: args, note: "Note: Write's parameters are named `file_path` and `content`. " + notes.join(' ') }
}
