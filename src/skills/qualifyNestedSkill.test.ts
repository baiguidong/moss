import { expect, test } from 'bun:test'
import { join } from 'node:path'
import type { Command } from '../types/command.js'
import { qualifyNestedSkills } from './qualifyNestedSkill.js'

const root = process.cwd()
function skill(dir: string): Command {
  return {
    type: 'prompt', loadedFrom: 'skills', source: 'projectSettings',
    name: 'review', description: 'fixture',
    skillRoot: join(root, dir, '.moss', 'skills', 'review'),
  } as Command
}

test('only a colliding nested project skill takes the relative directory name', () => {
  const nested = skill('part/sub')
  expect(qualifyNestedSkills([nested], root, [])[0]).toBe(nested)
  const [qualified] = qualifyNestedSkills([nested], root, ['review'])
  expect(qualified?.name).toBe('part/sub:review')
  expect(qualified?.userFacingName?.()).toBe('part/sub:review')
  expect(qualified?.nestedSkillName).toBe('review')
  expect(nested.name).toBe('review')
})

test('do not qualify a duplicate root, outside directory or already occupied name', () => {
  const names = ['review', 'part:review']
  for (const dir of ['.', '../outside', 'part']) {
    expect(qualifyNestedSkills([skill(dir)], root, names)).toEqual([])
  }
})

test('all colliding directories need qualification even without a root skill', () => {
  const skills = [skill('part'), skill('part/sub')]
  for (const batch of [skills, [...skills].reverse()]) {
    expect(qualifyNestedSkills(batch, root, []).map(s => s.name).sort())
      .toEqual(['part/sub:review', 'part:review'])
  }
})

test('a different project cannot claim a short name or force a collision', () => {
  const here = skill('part')
  expect(qualifyNestedSkills([skill('../elsewhere'), here], root, [])).toEqual([here])
})

test('a nested skill with paths cannot replace an active conditional skill', () => {
  const active = skill('.')
  const nested = { ...skill('part'), paths: ['src/**'] }
  expect(qualifyNestedSkills([nested], root, [], [active]).map(s => s.name))
    .toEqual(['review', 'part:review'])
})
