import { afterEach, beforeEach, expect, spyOn, test } from 'bun:test'
import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import {
  getAdditionalDirectoriesForMossMd,
  getOriginalCwd,
  setAdditionalDirectoriesForMossMd,
  setOriginalCwd,
} from '../bootstrap/state.js'
import { getFsImplementation } from './fsOperations.js'
import {
  clearMemoryFileCaches,
  getExternalMossMdIncludes,
  getInstructionFilesCacheKey,
  getMemoryFilesForNestedDirectory,
  processMdRules,
  processMemoryFile,
} from './mossmd.js'
import { resetCurrentSessionSettingsCache } from './settings/settingsCache.js'
import { getAutoMemPath, isAutoMemoryEnabled, isAutoMemPath, isExtractModeActive } from '../memdir/paths.js'

const originalCwd = getOriginalCwd()
const originalDirs = getAdditionalDirectoriesForMossMd()
const originalConfig = process.env.MOSS_CONFIG_DIR
let root: string
let workspace: string
let outside: string
let rules: string

beforeEach(async () => {
  root = await realpath(await mkdtemp(join(tmpdir(), 'moss-instructions-')))
  workspace = join(root, 'workspace')
  outside = join(root, 'outside')
  rules = join(workspace, '.moss', 'rules')
  process.env.MOSS_CONFIG_DIR = join(root, 'config')
  await mkdir(process.env.MOSS_CONFIG_DIR)
  await mkdir(rules, { recursive: true })
  await mkdir(outside)
  setOriginalCwd(workspace)
  setAdditionalDirectoriesForMossMd([])
  resetCurrentSessionSettingsCache()
})

afterEach(async () => {
  setOriginalCwd(originalCwd)
  setAdditionalDirectoriesForMossMd(originalDirs)
  if (originalConfig === undefined) delete process.env.MOSS_CONFIG_DIR
  else process.env.MOSS_CONFIG_DIR = originalConfig
  resetCurrentSessionSettingsCache()
  clearMemoryFileCaches()
  await rm(root, { recursive: true, force: true })
})

test('headless prompt marks additional instructions as loaded but keeps conditional rules pending', async () => {
  const { fetchSystemPromptParts } = await import('./queryContext.js')
  const nested = join(workspace, 'feature')
  const nestedRules = join(nested, '.moss', 'rules')
  await mkdir(nestedRules, { recursive: true })
  const instructions = join(nested, 'AGENTS.md')
  const general = join(nestedRules, 'general.md')
  const conditional = join(nestedRules, 'conditional.md')
  await writeFile(instructions, 'FEATURE_INSTRUCTIONS')
  await writeFile(general, 'FEATURE_GENERAL')
  await writeFile(conditional, '---\npaths: ["**/*.ts"]\n---\nFEATURE_CONDITIONAL')
  const previous = process.env.CLAUDE_CODE_ADDITIONAL_DIRECTORIES_CLAUDE_MD
  try {
    process.env.CLAUDE_CODE_ADDITIONAL_DIRECTORIES_CLAUDE_MD = '1'
    setAdditionalDirectoriesForMossMd([nested])
    const loadedNestedMemoryPaths = new Set<string>()
    const { userContext } = await fetchSystemPromptParts({
      tools: [], mainLoopModel: 'sonnet', mcpClients: [], customSystemPrompt: 'test',
      additionalWorkingDirectories: [nested], loadedNestedMemoryPaths,
    })
    expect(userContext.mossMd).toContain('FEATURE_INSTRUCTIONS')
    expect(userContext.mossMd).toContain('FEATURE_GENERAL')
    expect(userContext.mossMd).not.toContain('FEATURE_CONDITIONAL')
    expect(loadedNestedMemoryPaths.has(instructions)).toBe(true)
    expect(loadedNestedMemoryPaths.has(general)).toBe(true)
    expect(loadedNestedMemoryPaths.has(conditional)).toBe(false)
  } finally {
    if (previous === undefined) delete process.env.CLAUDE_CODE_ADDITIONAL_DIRECTORIES_CLAUDE_MD
    else process.env.CLAUDE_CODE_ADDITIONAL_DIRECTORIES_CLAUDE_MD = previous
  }
})

async function configure(permissions: object, user = false) {
  const dir = user ? join(root, 'config') : join(workspace, '.moss')
  await writeFile(join(dir, 'settings.json'), JSON.stringify({ permissions }))
  resetCurrentSessionSettingsCache()
}

async function link(name: string, dir = workspace) {
  const target = join(outside, name)
  await writeFile(target, name)
  const file = join(dir, name)
  await symlink(target, file, 'file')
  return file
}

const block = { blockReadsOutsideWorkingDirectories: true }

test('blocked project-local memory does not get automatic read or write access', async () => {
  await writeFile(join(workspace, '.moss', 'settings.local.json'), JSON.stringify({
    autoMemoryDirectory: outside,
  }))
  await configure(block, true)
  expect(isAutoMemoryEnabled()).toBe(false)
  expect(isExtractModeActive()).toBe(false)
  expect(isAutoMemPath(join(outside, 'MEMORY.md'))).toBe(false)
  await configure({ blockReadsOutsideWorkingDirectories: false }, true)
  expect(getAutoMemPath()).toContain(outside)
  expect(isAutoMemPath(join(outside, 'MEMORY.md'))).toBe(true)
})
const project = (file: string) => processMemoryFile(file, 'Project', new Set(), false)
const loadRules = (includeExternal: boolean) => processMdRules({
  rulesDir: rules,
  type: 'Project',
  processedPaths: new Set(),
  conditionalRule: false,
  includeExternal,
})

test.skipIf(process.platform !== 'win32')('instruction exclusions ignore drive case but retain directory case', async () => {
  const file = join(workspace, 'AGENTS.md')
  await writeFile(file, 'fixture')
  const opposite = file.replace(/^[a-z]/i, drive =>
    drive === drive.toLowerCase() ? drive.toUpperCase() : drive.toLowerCase(),
  )
  const excluded = async (pattern: string) => {
    await writeFile(join(root, 'config', 'settings.json'), JSON.stringify({ mossMdExcludes: [pattern] }))
    resetCurrentSessionSettingsCache()
    return project(file)
  }
  expect(await excluded(opposite)).toEqual([])
  expect(await excluded(opposite.replaceAll('\\', '/').replace('AGENTS.md', '*.md'))).toEqual([])
  expect(await excluded(file.replace('workspace', 'WORKSPACE'))).toHaveLength(1)
  expect(await processMemoryFile(file, 'Managed', new Set(), true)).toHaveLength(1)
})

test('rule exclusions check both the link name and the resolved file', async () => {
  const target = join(workspace, 'target.md')
  const alias = join(rules, 'alias.md')
  await writeFile(target, 'linked')
  await symlink(target, alias, 'file')
  await writeFile(join(rules, 'keep.md'), 'kept')
  const contents = async (pattern: string) => {
    const mossMdExcludes = [pattern.replaceAll('\\', '/')]
    await writeFile(join(root, 'config', 'settings.json'), JSON.stringify({ mossMdExcludes }))
    resetCurrentSessionSettingsCache()
    return (await loadRules(false)).map(f => f.content).sort()
  }
  expect(await contents(alias)).toEqual(['kept'])
  expect(await contents(join(rules, 'ali*.md'))).toEqual(['kept'])
  expect(await contents(target)).toEqual(['kept'])
  expect(await contents(join(rules, '**'))).toEqual([])
  expect(await contents(join(rules, 'other.md'))).toEqual(['kept', 'linked'])
})

test('only strips sentence punctuation after Markdown include names', async () => {
  const main = join(workspace, 'AGENTS.md')
  for (const name of ['one.md', 'two notes.MD', 'three.txt', 'skip.md']) {
    await writeFile(join(workspace, name), name)
  }
  await writeFile(main, [
    'See @one.md, @./two\\ notes.MD). and @one.md.',
    'Skip @three.txt, @skip.md。 @skip.md.bak and `@skip.md.`',
  ].join('\n'))
  expect((await project(main)).map(f => f.path)).toEqual([
    main,
    join(workspace, 'one.md'),
    join(workspace, 'two notes.MD'),
  ])
})

test('checks approved rule links, directory links and includes before opening a file', async () => {
  const linked = await link('rule.md', rules)
  await mkdir(join(outside, 'sub'))
  await writeFile(join(outside, 'sub', 'nested.md'), 'nested')
  await symlink(join(outside, 'sub'), join(rules, 'sub'), 'dir')
  await symlink(rules, join(rules, 'cycle'), 'dir')
  await writeFile(join(rules, 'local.md'), 'local')
  expect((await loadRules(false)).map(f => f.content)).toEqual(['local'])
  expect((await loadRules(true)).map(f => f.content).sort()).toEqual(['local', 'nested', 'rule.md'])
  const main = join(workspace, 'CLAUDE.md')
  await writeFile(main, '@./piece.md, @./piece.md')
  await link('piece.md')
  expect(await project(main)).toHaveLength(1)
  const approved = await processMemoryFile(main, 'Project', new Set(), true)
  expect(getExternalMossMdIncludes(approved)).toEqual([
    { path: join(outside, 'piece.md'), parent: main },
  ])
  await configure(block)
  const read = spyOn(getFsImplementation(), 'readFile')
  try {
    expect((await loadRules(true)).map(f => f.content)).toEqual(['local'])
    expect(await processMemoryFile(main, 'Project', new Set(), true)).toHaveLength(1)
    expect(read.mock.calls.map(([path]) => path)).toEqual([join(rules, 'local.md'), main])
  } finally {
    read.mockRestore()
  }
  await configure({ deny: ['Read(/.moss/rules/rule.md)'] })
  expect((await loadRules(true)).map(f => f.content).sort()).toEqual(['local', 'nested'])
  expect(await realpath(linked)).toBe(join(outside, 'rule.md'))
})

test('a project cannot grant itself additional directories or relax the user boundary', async () => {
  const file = await link('AGENTS.md')
  expect(await project(file)).toHaveLength(1)
  const key = getInstructionFilesCacheKey()
  await configure({ ...block, additionalDirectories: [outside] })
  expect(await project(file)).toEqual([])
  expect(getInstructionFilesCacheKey()).not.toBe(key)
  await configure(block, true)
  await configure({ blockReadsOutsideWorkingDirectories: false })
  expect(await project(file)).toEqual([])
  const parent = join(root, 'CLAUDE.md')
  await writeFile(parent, 'parent')
  expect(await project(parent)).toHaveLength(1)
  setAdditionalDirectoriesForMossMd([outside])
  expect(await project(file)).toHaveLength(1)
  setAdditionalDirectoriesForMossMd([])
  await configure({ ...block, additionalDirectories: [outside] }, true)
  expect(await project(file)).toHaveLength(1)
  await configure({ deny: ['Read'] })
  expect(await project(file)).toEqual([])
  expect(await processMemoryFile(file, 'User', new Set(), true)).toHaveLength(1)
  expect(await processMemoryFile(file, 'Managed', new Set(), true)).toHaveLength(1)
  await configure({ blockReadsOutsideWorkingDirectories: 'invalid', deny: ['Read'] })
  expect(await project(file)).toEqual([])
})

test('nested project and local files check both link and target and retain siblings', async () => {
  const dir = join(workspace, 'sub')
  await mkdir(dir)
  await link('CLAUDE.md', dir)
  await link('AGENTS.local.md', dir)
  await writeFile(join(dir, 'AGENTS.md'), 'inside')
  const contents = async () => (await getMemoryFilesForNestedDirectory(
    dir, join(dir, 'code.ts'), new Set(),
  )).map(f => f.content)
  expect(await contents()).toEqual(['CLAUDE.md', 'inside', 'AGENTS.local.md'])
  await configure({ deny: ['Read(/sub/CLAUDE.md)'] })
  expect(await contents()).toEqual(['inside', 'AGENTS.local.md'])
  await configure({ deny: ['Read(//**/outside/AGENTS.local.md)'] })
  expect(await contents()).toEqual(['CLAUDE.md', 'inside'])
  await configure(block)
  expect(await contents()).toEqual(['inside'])
  await configure({ deny: ['Read(*)'] })
  expect(await contents()).toEqual([])
})
