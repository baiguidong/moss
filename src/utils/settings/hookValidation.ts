import { HOOK_EVENTS } from '../../entrypoints/agentSdkTypes.js'
import type { ValidationError } from './validation.js'

const knownEvents = new Set<string>(HOOK_EVENTS)
const guardEvents = new Set(['PreToolUse', 'PermissionRequest', 'PreSkillShellCommand'])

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

// An unknown event may hold an ordinary future matcher list. Leave misplaced
// guard events and ambiguous standalone matchers to strict schema validation.
function containsGuard(value: unknown, depth: number, countMatchers: boolean, inHooksList = false): boolean {
  if (Array.isArray(value)) {
    return depth > 0 && value.some(item => containsGuard(item, depth - 1, countMatchers, inHooksList))
  }
  if (!isObject(value)) return false
  if (Object.entries(value).some(([name, item]) =>
    guardEvents.has(name) && item != null && !(Array.isArray(item) && item.length === 0),
  )) return true
  if (countMatchers && isMatcher(value)) return true
  if (depth === 0 || (inHooksList && typeof value.type === 'string')) return false
  return Object.entries(value).some(([name, item]) =>
    containsGuard(item, depth - 1, countMatchers && !knownEvents.has(name), name === 'hooks' && Array.isArray(item)),
  )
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

export function filterUnknownHookEvents(data: unknown, file: string): ValidationError[] {
  if (!isObject(data) || !isObject(data.hooks) || isMatcher(data.hooks)) return []
  const hooks = data.hooks
  const warnings: ValidationError[] = []
  for (const [name, value] of Object.entries(hooks)) {
    if (knownEvents.has(name) || guardEvents.has(name)) continue
    if (containsGuard(value, 3, !Array.isArray(value))) continue
    const label = displayEventName(name)
    delete hooks[name]
    warnings.push({
      file,
      path: `hooks.${label}`,
      message: `Unknown hook event "${label}" was ignored. Valid events: ${HOOK_EVENTS.join(', ')}`,
      severity: 'warning',
      preserveOnWrite: true,
      invalidValue: label,
    })
  }
  if (warnings.length > 0 && Object.keys(hooks).length === 0) delete data.hooks
  return warnings
}
