import type { ZodError } from 'zod/v4'
import { HOOK_EVENTS } from '../../entrypoints/agentSdkTypes.js'
import { HookCommandSchema, HookMatcherSchema } from '../../schemas/hooks.js'
import type { ValidationError } from './validation.js'

const knownEvents = new Set<string>(HOOK_EVENTS)
const guardEvents = new Set(['PreToolUse', 'PermissionRequest', 'PreSkillShellCommand'])

// These records can contain arbitrary user or server data, including names
// that happen to match a hook event.
const freeFormRecords = new Set([
  'mcpServers', 'managedMcpServers', 'lspServers', 'pluginConfigs', 'enabledPlugins',
  'extraKnownMarketplaces', 'env', 'skillOverrides', 'modelSettings',
])

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function isMatcher(value: Record<string, unknown>): boolean {
  if (!('matcher' in value) && Object.keys(value).some(key => knownEvents.has(key))) {
    return false
  }
  const hooks = value.hooks
  if (Array.isArray(hooks)) return hooks.length > 0
  return isObject(hooks) && ('matcher' in value || typeof hooks.type === 'string')
}

function hasGuardEvent(value: Record<string, unknown>): boolean {
  return Object.entries(value).some(([name, item]) =>
    guardEvents.has(name) && item != null && !(Array.isArray(item) && item.length === 0),
  )
}

// An unknown event may hold an ordinary future matcher list. Leave misplaced
// guard events and ambiguous standalone matchers to strict schema validation.
function containsGuard(
  value: unknown,
  depth: number,
  countMatchers: boolean,
  inHooksList = false,
  skipKeys?: ReadonlySet<string>,
): boolean {
  if (Array.isArray(value)) {
    return depth > 0 && value.some(item => containsGuard(item, depth - 1, countMatchers, inHooksList, skipKeys))
  }
  if (!isObject(value)) return false
  if (hasGuardEvent(value) || (countMatchers && isMatcher(value))) return true
  if (depth === 0 || (inHooksList && typeof value.type === 'string')) return false
  return Object.entries(value).some(([name, item]) =>
    !skipKeys?.has(name) && containsGuard(
      item, depth - 1, countMatchers && !knownEvents.has(name), name === 'hooks' && Array.isArray(item), skipKeys,
    ),
  )
}

function ambiguousHookArray(value: unknown[]): boolean {
  // A direct object could be a misplaced matcher. Also preserve guards in
  // nested arrays and null markers at the upstream document-copy depth limit.
  const pending = [{ items: value, depth: 1 }]
  while (pending.length) {
    const { items, depth } = pending.pop()!
    for (const item of items) {
      if (Array.isArray(item)) pending.push({ items: item, depth: depth + 1 })
      else if (isObject(item)) {
        if (depth === 1 || isMatcher(item) || hasGuardEvent(item)) return true
        if (depth >= 32 && Object.values(item).includes(null)) return true
      } else if (depth >= 32 && item === null) return true
    }
  }
  return false
}

function displayEventName(name: string): string {
  if (!/[\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}\u2028\u2029]/u.test(name)) return name

  // Preserve emoji sequences within a grapheme, while making invisible
  // characters in diagnostic paths visible on a single terminal line.
  const emojiOrControl = /(^\u{1F3F4}\u{E0067}\u{E0062}(?:\u{E0065}\u{E006E}\u{E0067}|\u{E0073}\u{E0063}\u{E0074}|\u{E0077}\u{E006C}\u{E0073})\u{E007F}$|\p{Extended_Pictographic}(?:\uFE0E|[\uFE0F\u{1F3FB}-\u{1F3FF}]?(?:\u200D(?=\p{Extended_Pictographic}))?)|^[#*0-9]\uFE0F(?=\u20E3$))|[\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}\u2028\u2029]/gu
  let result = ''
  for (const { segment } of new Intl.Segmenter().segment(name)) {
    result += segment.replace(emojiOrControl, (character: string, emoji: string | undefined) => {
      if (emoji) return emoji
      if (character === '\n') return '␤'
      const code = character.codePointAt(0)!
      if (code < 32) return String.fromCodePoint(0x2400 + code)
      if (code === 127) return '␡'
      return '\\u{' + code.toString(16).toUpperCase() + '}'
    })
  }
  return result
}

function valueType(value: unknown): string {
  if (value === null) return 'null'
  return Array.isArray(value) ? 'array' : typeof value
}

function describeType(value: unknown): string {
  const type = valueType(value)
  if (value == null) return type
  return (type === 'array' || type === 'object' ? 'an ' : 'a ') + type
}

function validationDetails(error: ZodError): string {
  return error.issues.map(issue => {
    const path = issue.path.map(String).join('.')
    return path ? path + ': ' + issue.message : issue.message
  }).join('; ')
}

function warning(file: string, path: string, message: string, invalidValue: string, preserveOnWrite = false): ValidationError {
  return { file, path, message, invalidValue, severity: 'warning', ...(preserveOnWrite && { preserveOnWrite }) }
}

function invalidEntry(entry: unknown): { problem: string; received: string; aboutType?: boolean } | undefined {
  if (!isObject(entry)) {
    const received = describeType(entry)
    return { problem: 'Hook entry must be an object; received ' + received, received }
  }
  if (typeof entry.type !== 'string') {
    const received = describeType(entry.type)
    const problem = entry.type === undefined
      ? 'Hook entry has no "type"'
      : 'Hook entry "type" must be a string; received ' + received
    return { problem, received, aboutType: true }
  }
  const schema = HookCommandSchema()
  if (!schema.options.some(option => option.shape.type.value === entry.type)) {
    const type = displayEventName(entry.type)
    return { problem: 'Unknown hook type "' + type + '"', received: type, aboutType: true }
  }
  const result = schema.safeParse(entry)
  if (!result.success) {
    return { problem: 'Invalid ' + entry.type + ' hook (' + validationDetails(result.error) + ')', received: entry.type }
  }
}

function filterMatchers(matchers: unknown[], eventPath: string, file: string, warnings: ValidationError[]): unknown[] {
  const accepted = []
  for (const [index, matcher] of matchers.entries()) {
    const path = eventPath + '.' + index
    if (!isObject(matcher) || !Array.isArray(matcher.hooks)) {
      const received = describeType(isObject(matcher) ? matcher.hooks : matcher)
      const problem = isObject(matcher) ? 'Hook matcher "hooks" must be an array of hook entries' : 'Hook matcher must be an object'
      warnings.push(warning(file, path, problem + '; received ' + received + '; matcher ignored.', received, true))
      continue
    }
    const entryWarnings: ValidationError[] = []
    const hooks = matcher.hooks.filter((entry, entryIndex) => {
      const issue = invalidEntry(entry)
      if (!issue) return true
      const entryPath = path + '.hooks.' + entryIndex + (issue.aboutType ? '.type' : '')
      const types = issue.aboutType ? HookCommandSchema().options.map(option => option.shape.type.value).join(', ') : ''
      const message = issue.problem + '; entry ignored.' + (types ? ' Valid types: ' + types : '')
      entryWarnings.push(warning(file, entryPath, message, issue.received, true))
      return false
    })
    const candidate = { ...matcher, hooks }
    const result = HookMatcherSchema().safeParse(candidate)
    if (result.success) {
      warnings.push(...entryWarnings)
      accepted.push(candidate)
    } else {
      const message = 'Invalid hook matcher (' + validationDetails(result.error) + '); matcher ignored.'
      warnings.push(warning(file, path, message, 'matcher', true))
    }
  }
  return accepted
}

export function filterHookSettingsForLoad(data: unknown, file: string): ValidationError[] {
  if (!isObject(data) || !('hooks' in data)) return []
  if (hasGuardEvent(data) || Object.entries(data).some(([name, value]) =>
    name !== 'hooks' && !freeFormRecords.has(name) &&
    containsGuard(value, 3, !knownEvents.has(name), false, freeFormRecords),
  )) return []

  const hooks = data.hooks
  if (!isObject(hooks)) {
    if (Array.isArray(hooks) && ambiguousHookArray(hooks)) return []
    delete data.hooks
    const type = valueType(hooks)
    const message = `"hooks" must be an object mapping event names to matcher arrays; received ${type}. This field was ignored.`
    return [warning(file, 'hooks', message, type)]
  }
  if (isMatcher(hooks)) return []
  const effective = { ...hooks }
  const warnings: ValidationError[] = []
  for (const [name, value] of Object.entries(hooks)) {
    const label = displayEventName(name)
    const path = 'hooks.' + label
    if (!knownEvents.has(name)) {
      if (guardEvents.has(name) || containsGuard(value, 3, !Array.isArray(value))) return []
      delete effective[name]
      const message = `Unknown hook event "${label}" was ignored. Valid events: ${HOOK_EVENTS.join(', ')}`
      warnings.push(warning(file, path, message, label, true))
    } else if (!Array.isArray(value)) {
      if ((guardEvents.has(name) && value !== null) || containsGuard(value, 3, false)) return []
      delete effective[name]
      const type = valueType(value)
      const message = `Hook event "${label}" must be an array of matchers; received ${type}. This entry was ignored.`
      warnings.push(warning(file, path, message, type, value !== null))
    } else {
      if (value.some(matcher => containsGuard(matcher, 3, false))) return []
      if (!guardEvents.has(name)) effective[name] = filterMatchers(value, path, file, warnings)
    }
  }
  if (warnings.length > 0) {
    if (Object.keys(effective).length > 0) data.hooks = effective
    else delete data.hooks
  }
  return warnings
}
