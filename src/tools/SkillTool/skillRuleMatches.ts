export function skillRuleMatches(rule: string, commandName: string): boolean {
  const name = rule.startsWith('/') ? rule.slice(1) : rule
  if (name === commandName) return true
  const prefixRule = name.endsWith(':*') || (name.length > 2 && name.endsWith(' *'))
  return prefixRule && commandName.startsWith(name.slice(0, -2))
}
