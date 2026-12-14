import { firstLineOf } from '../../utils/stringUtils.js'

type Input = Record<string, unknown>

const allowedFields = new Set(['subject', 'description', 'activeForm', 'metadata'])
const aliases = [
  ['title', 'subject'],
  ['name', 'subject'],
  ['content', 'description'],
  ['active_form', 'activeForm'],
] as const

function isRecord(value: unknown): value is Input {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function hasText(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== ''
}

function isBatch(args: Input) {
  return Object.hasOwn(args, 'tasks') || Object.hasOwn(args, 'todos')
}

function hasAgentFields(args: Input) {
  return Object.hasOwn(args, 'prompt') || Object.hasOwn(args, 'subagent_type')
}

function hasTaskFields(args: Input) {
  return hasText(args.subject) && hasText(args.description)
}

function subjectFromDescription(description: string) {
  const firstLine = firstLineOf(description).trim()
  const chars = Array.from(firstLine)
  if (chars.length <= 80) return firstLine
  const prefix = chars.slice(0, 80).join('')
  const wordEnd = prefix.lastIndexOf(' ')
  return (wordEnd > 40 ? prefix.slice(0, wordEnd) : prefix).trim()
}

// Called only after the strict schema rejects the model's original arguments.
export function repairTaskCreateInput(input: unknown): Input | undefined {
  if (!isRecord(input) || isBatch(input) || (hasAgentFields(input) && !hasTaskFields(input))) return
  let args = { ...input }
  if (!Object.hasOwn(args, 'subject') && !Object.hasOwn(args, 'description') && Object.hasOwn(args, 'task')) {
    const { task, ...outer } = args
    if (hasText(task)) args = { ...outer, description: task }
    else if (isRecord(task) && !isBatch(task) && (!hasAgentFields(task) || hasTaskFields(task))) {
      args = { ...outer, ...task }
    } else return
  }

  for (const [alias, field] of aliases) {
    if (Object.hasOwn(args, field) || !hasText(args[alias])) continue
    args[field] = args[alias]
    delete args[alias]
  }
  if (!Object.hasOwn(args, 'description') && hasText(args.subject)) args.description = args.subject
  if (!Object.hasOwn(args, 'subject') && hasText(args.description)) args.subject = subjectFromDescription(args.description)

  if (hasTaskFields(args)) {
    for (const key of Object.keys(args)) {
      if (!allowedFields.has(key)) delete args[key]
    }
    if (typeof args.activeForm !== 'string') delete args.activeForm
    if (!isRecord(args.metadata)) delete args.metadata
  }
  return args
}

export function taskCreateValidationHint(input: unknown): string | undefined {
  if (!isRecord(input)) return
  const nested = isRecord(input.task) ? input.task : undefined
  if (isBatch(input) || (nested && isBatch(nested))) {
    return 'TaskCreate creates ONE task per call and has no `tasks` or `todos` parameter. Call TaskCreate once per task, passing `subject` (a brief title) and `description` (what needs to be done) as top-level string parameters.'
  }
  if (!hasTaskFields(input) && (hasAgentFields(input) || (nested && hasAgentFields(nested)))) {
    return 'This call used Agent-tool parameters (`prompt`/`subagent_type`). TaskCreate adds an item to the task list and takes `subject` and `description` string parameters. To delegate work to a subagent, use the Agent tool instead.'
  }
  return undefined
}
