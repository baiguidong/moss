import { stripVTControlCharacters } from 'node:util'

const grantOptions = new Set(['--allowedTools', '--allowed-tools', '--tools'])
const otherLists = new Set([
  '--add-dir', '--disallowedTools', '--disallowed-tools', '--betas', '--mcp-config',
])

function looksLikeText(value: string): boolean {
  if (/^(?:[.~{\\]|\/[^/\s]*\/|\w+:\S)/.test(value)) return false
  return /\s|\P{ASCII}/u.test(value) &&
    value.replace(/\(.*\)/gs, '').split(/[\s,]+/).some(word =>
      word && !/^(?:[A-Z]|mcp__)/.test(word),
    )
}

// Split only outside a tool rule. A shell command may contain spaces and commas.
function ruleNames(value: string): string[] {
  const names: string[] = []
  let depth = 0
  let name = ''
  for (const char of value) {
    if (char === '(') depth++
    if (!depth && /[\s,]/.test(char)) {
      if (name) names.push(name)
      name = ''
    } else if (!depth) name += char
    if (char === ')' && depth) depth--
  }
  if (name) names.push(name)
  return names
}

function ambiguousGrant(values: string[], known: ReadonlySet<string>) {
  const isTool = (name: string) =>
    known.has(name.replace(/^!/, '')) || /^!?(mcp__|preset:)/.test(name)
  for (const value of [...values].reverse()) {
    const names = ruleNames(value)
    if (names.every(isTool)) continue
    if (names.some(isTool) && names.some(name =>
      !isTool(name) && /[/?#]|^[.~{\\]/.test(name),
    )) return value
    if (looksLikeText(value) || (names.length > 1 && /\s/.test(value))) return value
  }
  const rest = values.slice(1)
  if (rest.length > 1 && rest.flatMap(ruleNames).some(name =>
    !isTool(name) && !/^!?(?:[A-Z]\w*|\w*_\w+)\*?$/.test(name),
  )) return rest.join(' ')
}

export function detectListPrompt(args: string[], known: ReadonlySet<string>) {
  let warning: { stop: boolean; message: string } | undefined
  for (let i = 0; i < args.length; i++) {
    const flag = args[i]!
    if (flag === '--') break
    const stop = grantOptions.has(flag)
    if (!stop && !otherLists.has(flag)) continue
    const values: string[] = []
    while (args[i + 1] !== undefined && !args[i + 1]!.startsWith('-')) {
      values.push(args[++i]!.trim())
    }
    if (values.length < 2) continue
    const last = values[values.length - 1]!
    const suspect = stop ? ambiguousGrant(values, known) : looksLikeText(last) && last
    if (!suspect) continue
    const clean = stripVTControlCharacters(suspect).replace(/\s+/g, ' ')
    const preview = clean.length > 40 ? clean.slice(0, 39) + '\u2026' : clean
    const message = JSON.stringify(preview) + ' was read as a value of ' + flag +
      '. Put the prompt before ' + flag + ' or after --.'
    if (stop) return {
      stop,
      message: message + '\nMoss stopped before granting tools. Use a single list such as ' +
        flag + ' "Read,Grep".',
    }
    warning ??= { stop, message }
  }
  return warning
}
