import { dirname, isAbsolute, relative, sep } from 'node:path'
import type { Command } from '../types/command.js'

export function qualifyNestedSkills(
  skills: readonly Command[],
  cwd: string,
  baseNames: readonly string[],
  conditional: readonly Command[] = [],
): Command[] {
  const occupied = new Set(baseNames)
  const result: Command[] = []
  for (const skill of conditional) {
    if (occupied.has(skill.name)) continue
    result.push(skill)
    occupied.add(skill.name)
  }

  // Count all directories first so discovery order never picks a short-name winner.
  const scopes = new Map<Command, string>()
  const counts = new Map<string, number>()
  for (const skill of skills) {
    if (skill.type !== 'prompt' || !skill.skillRoot) continue
    // A discovered root is <scope>/.moss/skills/<name>.
    const scope = relative(cwd, dirname(dirname(dirname(skill.skillRoot))))
    if (!scope || isAbsolute(scope) || scope === '..' || scope.startsWith('..' + sep)) {
      continue
    }
    scopes.set(skill, scope.split(sep).join('/'))
    counts.set(skill.name, (counts.get(skill.name) ?? 0) + 1)
  }

  for (const [skill, scope] of scopes) {
    if (!occupied.has(skill.name) && counts.get(skill.name) === 1) {
      result.push(skill)
      occupied.add(skill.name)
      continue
    }
    const name = `${scope}:${skill.name}`
    if (occupied.has(name)) continue
    occupied.add(name)
    result.push({ ...skill, name, nestedSkillName: skill.name, userFacingName: () => name })
  }
  return result
}
