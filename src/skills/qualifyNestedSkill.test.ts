import { expect, test } from 'bun:test'
import { once } from 'node:events'
import { mkdir, mkdtemp, realpath, rename, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import type { Command } from '../types/command.js'
import { qualifyNestedSkills } from './qualifyNestedSkill.js'

const root = process.cwd()

test('desktop skill reload evicts only the changed project and stops on disposal', async () => {
  const { watchProjectSkills } = await import('../utils/skills/skillChangeDetector.js')
  const { getCommands } = await import('../commands.js')
  const dir = await realpath(await mkdtemp(join(tmpdir(), 'moss-skill-desktop-')))
  const controller = new AbortController()
  const other = join(dir, 'other')
  const project = join(dir, 'project')
  const file = (path: string) => join(path, '.moss', 'commands', 'reload292.md')
  const find = async (path: string) =>
    (await getCommands(path)).find(command => command.name === 'reload292')
  try {
    for (const path of [project, other]) {
      await mkdir(join(path, '.moss', 'commands'), { recursive: true })
      await writeFile(file(path), 'first')
    }
    const before = await find(other)
    expect(before).toBeDefined()
    expect(await find(project)).toBeDefined()
    let changes = 0
    const watcher = watchProjectSkills(project, controller.signal, () => {
      changes++
    }, { reloadDebounce: 20, chokidarInterval: 30 })
    await once(watcher!, 'ready')
    await rm(file(project))
    for (let i = 0; i < 80 && !changes; i++) await delay(25)
    expect(changes).toBe(1)
    expect(await find(project)).toBeUndefined()
    expect(await find(other)).toBe(before)
    controller.abort()
    expect(watcher!.closed).toBe(true)
  } finally {
    controller.abort()
    await rm(dir, { recursive: true, force: true })
  }
})

test('skill watchers follow restored directories without monitoring their siblings', async () => {
  const { watchSkillDirectories } = await import('../utils/skills/skillChangeDetector.js')
  const dir = await realpath(await mkdtemp(join(tmpdir(), 'moss-skill-reload-')))
  const parent = join(dir, '.git', 'project', '.moss')
  const roots = ['skills', 'commands'].map(name => join(parent, name))
  for (const path of roots) {
    await mkdir(path, { recursive: true })
    await writeFile(join(path, 'sample.md'), 'first')
  }
  const watcher = watchSkillDirectories(roots, {
    stabilityThreshold: 30, pollInterval: 10, chokidarInterval: 30,
  })
  const addedFiles: string[] = []
  watcher.on('add', path => addedFiles.push(path))
  try {
    await once(watcher, 'ready')
    await writeFile(join(parent, 'unrelated.md'), 'ignore')
    await mkdir(join(parent, 'skills', '.git'))
    await writeFile(join(parent, 'skills', '.git', 'internal.md'), 'ignore')
    for (const path of roots) {
      const removed = once(watcher, 'unlink', { signal: AbortSignal.timeout(4000) })
      await rename(path, join(dir, 'away'))
      await removed
      const added = once(watcher, 'add', { signal: AbortSignal.timeout(4000) })
      await rename(join(dir, 'away'), path)
      expect((await added)[0]).toBe(join(path, 'sample.md'))
    }
    expect(addedFiles).toEqual(roots.map(path => join(path, 'sample.md')))
  } finally {
    await watcher.close()
    await rm(dir, { recursive: true, force: true })
  }
}, 16000)

test('skill watchers skip only the removed skills directory', async () => {
  const { watchSkillDirectories } = await import('../utils/skills/skillChangeDetector.js')
  const dir = await realpath(await mkdtemp(join(tmpdir(), 'moss-trash-')))
  const skills = join(dir, 'skills')
  const commands = join(dir, 'commands')
  for (const path of [join(skills, '.trash'), join(skills, '.trash-other'), join(commands, '.trash')]) {
    await mkdir(path, { recursive: true })
    await writeFile(join(path, 'sample.md'), 'test')
  }
  const watcher = watchSkillDirectories([skills, commands])
  try {
    await once(watcher, 'ready')
    const watched = watcher.getWatched()
    expect(watched[skills]).toContain('.trash-other')
    expect(watched[commands]).toContain('.trash')
    expect(watched[skills]).not.toContain('.trash')
    expect(watched[join(skills, '.trash')]).toBeUndefined()
  } finally {
    await watcher.close()
    await rm(dir, { recursive: true, force: true })
  }
})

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
