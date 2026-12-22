import type { Command } from '../../types/command.js'
import { skillRuleMatches } from './skillRuleMatches.js'

const prefix = 'anthropic-skills:'

export function skillSuggestion(
  requested: string,
  commands: readonly Command[],
  denies: Iterable<string>,
): string | undefined {
  if (!requested.startsWith(prefix)) return undefined
  const name = requested.slice(prefix.length)
  const candidate = commands.find(c => c.name === name)
  if (
    !candidate ||
    candidate.type !== 'prompt' ||
    candidate.disableModelInvocation ||
    candidate.source === 'builtin'
  ) return undefined

  for (const rule of denies) {
    if (
      skillRuleMatches(rule, name) ||
      (candidate.nestedSkillName && skillRuleMatches(rule, candidate.nestedSkillName))
    ) return undefined
  }
  return name
}
