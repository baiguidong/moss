import { expect, test } from 'bun:test'
import { mkdir, mkdtemp, realpath, rm, symlink, unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parsePermissionRuleWithWildcard, permissionRuleValueFromString } from '../permissions/permissionRuleParser.js'
import { getInitialSettings } from '../settings/settings.js'
import { getMossConfigHomeDir } from '../envUtils.js'
import { getGlobalMossFile } from '../env.js'
import { resetSettingsCache } from '../settings/settingsCache.js'
import { getAllowedSettingSources, getOriginalCwd, setAllowedSettingSources } from '../../bootstrap/state.js'
import { bareGitProtectedEntries, convertToSandboxRuntimeConfig, detectWorktreeMainRepoPath, expandSandboxDenyPaths, sandboxReadRulesForDisplay, shouldAutoAllowSandboxNetwork } from './sandbox-adapter.js'

test('auto-allow and bypass modes approve sandbox network requests', () => {
  expect(shouldAutoAllowSandboxNetwork('auto', false)).toBe(true)
  expect(shouldAutoAllowSandboxNetwork('default', true)).toBe(true)
  expect(shouldAutoAllowSandboxNetwork('bypassPermissions', false)).toBe(true)
  expect(shouldAutoAllowSandboxNetwork('default', false)).toBe(false)
  expect(shouldAutoAllowSandboxNetwork('acceptEdits', true)).toBe(false)
})

test('Bash prompt and sandbox config use the original read rules without scanning the home directory', () => {
  const filesystem = { denyRead: ['~/**/.env'], allowRead: ['~/safe/**/.env'] }
  const shown = sandboxReadRulesForDisplay(filesystem)
  expect(shown).toEqual({ denyOnly: ['~/**/.env'], allowWithinDeny: ['~/safe/**/.env'] })
  expect(sandboxReadRulesForDisplay(undefined)).toEqual({ denyOnly: [], allowWithinDeny: [] })
})

test('sandbox protects file checkpoints and privileged config paths independently of write grants', () => {
  const { filesystem } = convertToSandboxRuntimeConfig({})
  const home = getMossConfigHomeDir()
  expect(filesystem.denyRead).toContain(join(home, 'file-history'))
  expect(filesystem.denyRead).not.toContain(home)
  expect(filesystem.denyWrite).toContain(getGlobalMossFile())
  for (const root of [home, join(getOriginalCwd(), '.moss')]) {
    for (const dir of ['hooks', 'commands', 'agents', 'skills']) {
      expect(filesystem.denyWrite).toContain(join(root, dir))
    }
    expect(filesystem.denyWrite).not.toContain(root)
  }
})

test('a shared Git directory must point back to the linked checkout', async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'moss-linked-repo-')))
  try {
    const link = join(root, 'linked')
    const meta = join(root, 'main', '.git', 'worktrees', 'fixture')
    await mkdir(meta, { recursive: true })
    await mkdir(link)
    await writeFile(join(link, '.git'), 'gitdir: ../main/.git/worktrees/fixture\n')
    expect(await detectWorktreeMainRepoPath(link)).toBeNull()
    await writeFile(join(meta, 'gitdir'), join(link, '.git') + '\n')
    expect(await detectWorktreeMainRepoPath(link)).toBe(join(root, 'main'))
    await writeFile(join(meta, 'gitdir'), join(root, 'missing', '.git') + '\n')
    expect(await detectWorktreeMainRepoPath(link)).toBeNull()
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('ordinary hooks and config are never scheduled for bare repo cleanup', async () => {
  const root = await mkdtemp(join(tmpdir(), 'moss-bare-git-'))
  try {
    expect(bareGitProtectedEntries(root)).toEqual(['HEAD', 'objects', 'refs'])
    for (const name of ['hooks', 'config', 'objects', 'refs']) await mkdir(join(root, name))
    expect(bareGitProtectedEntries(root)).not.toContain('hooks')
    await writeFile(join(root, 'HEAD'), 'ref: refs/heads/main')
    expect(bareGitProtectedEntries(root)).toContain('hooks')
    expect(bareGitProtectedEntries(root)).toContain('config')
    expect(bareGitProtectedEntries(join(root, '.git'))).toContain('config')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('macOS sandbox denies follow the current linked parent and retain the glob', async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'moss-deny-target-')))
  try {
    const link = join(root, 'link')
    const rules = [join(link, 'missing', '*.json'), join(link, 'secret'), 'unchanged*']
    for (const dir of ['first', 'second']) {
      const target = join(root, dir)
      await mkdir(target)
      await symlink(target, link)
      const paths = expandSandboxDenyPaths(rules)
      expect(paths).toEqual([...rules, join(target, 'missing', '*.json'), join(target, 'secret')])
      await unlink(link)
    }
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('sandbox domain rules normalize a final DNS dot without broadening matches', () => {
  const { network } = convertToSandboxRuntimeConfig({
    sandbox: { network: {
      allowedDomains: ['one.example.invalid.'], deniedDomains: ['two.example.invalid.'],
    } },
    permissions: { deny: ['WebFetch(domain:*.private.invalid.)'] },
  })
  expect(network.allowedDomains).toEqual(['one.example.invalid'])
  expect(network.deniedDomains).toEqual(['two.example.invalid', '*.private.invalid'])
})

test('sandbox forwards explicitly allowed macOS Mach services', () => {
  const allowMachLookup = ['com.example.fixture']
  const config = convertToSandboxRuntimeConfig({ sandbox: { network: { allowMachLookup } } })
  expect(config.network.allowMachLookup).toEqual(allowMachLookup)
})

test('sandbox filesystem rules come only from enabled settings sources', async () => {
  const root = await mkdtemp(join(tmpdir(), 'moss-sandbox-sources-'))
  const previous = process.env.MOSS_CONFIG_DIR
  const sources = getAllowedSettingSources()
  try {
    process.env.MOSS_CONFIG_DIR = root
    const target = join(root, 'user-only')
    await writeFile(join(root, 'settings.json'), JSON.stringify({
      sandbox: { filesystem: { denyRead: [target], allowWrite: [target] } },
    }))
    setAllowedSettingSources(['projectSettings'])
    resetSettingsCache()
    const { filesystem } = convertToSandboxRuntimeConfig(getInitialSettings())
    expect(filesystem.denyRead).not.toContain(target)
    expect(filesystem.allowWrite).not.toContain(target)
    expect(filesystem.denyWrite).toContain(join(root, 'settings.json'))
  } finally {
    if (previous === undefined) delete process.env.MOSS_CONFIG_DIR
    else process.env.MOSS_CONFIG_DIR = previous
    setAllowedSettingSources(sources)
    resetSettingsCache()
    await rm(root, { recursive: true, force: true })
  }
})

test('Windows sandbox paths retain UNC separators without changing tool-wide rules', () => {
  const network = '\\\\host\\share\\x(y)'
  expect(parsePermissionRuleWithWildcard('Edit(' + network + ')', true).ruleContent).toBe(network)
  expect(parsePermissionRuleWithWildcard('Read(C:\\dir\\\\a\\(1\\))', true).ruleContent)
    .toBe('C:\\dir\\\\a(1)')
  expect(permissionRuleValueFromString('Read(*)')).toEqual({ toolName: 'Read' })
})

test('sandbox keeps nested and escaped parentheses in filesystem rules', async () => {
  const root = await mkdtemp(join(tmpdir(), 'moss-sandbox-rules-'))
  const previous = process.env.MOSS_CONFIG_DIR
  try {
    process.env.MOSS_CONFIG_DIR = root
    await writeFile(join(root, 'settings.json'), JSON.stringify({
      permissions: {
        allow: ['Edit(./a(b)/ok)'],
        deny: [
          'Edit(./a(b(c))/file)',
          'Edit(./a\\(b\\)/other)',
          'Read(./read(1)/file)',
          'Read(*)',
          'Edit(./bad)tail',
        ],
      },
    }))
    resetSettingsCache()
    const { filesystem } = convertToSandboxRuntimeConfig(getInitialSettings())
    expect(filesystem.allowWrite).toContain('./a(b)/ok')
    expect(filesystem.denyWrite).toContain('./a(b(c))/file')
    expect(filesystem.denyWrite).toContain('./a(b)/other')
    expect(filesystem.denyRead).toContain('./read(1)/file')
    expect(filesystem.denyRead).toContain('*')
    expect(filesystem.denyWrite).not.toContain('./bad')
  } finally {
    if (previous === undefined) delete process.env.MOSS_CONFIG_DIR
    else process.env.MOSS_CONFIG_DIR = previous
    resetSettingsCache()
    await rm(root, { recursive: true, force: true })
  }
})
