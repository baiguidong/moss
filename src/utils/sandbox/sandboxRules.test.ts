import { expect, test } from 'bun:test'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parsePermissionRuleWithWildcard, permissionRuleValueFromString } from '../permissions/permissionRuleParser.js'
import { getInitialSettings } from '../settings/settings.js'
import { resetSettingsCache } from '../settings/settingsCache.js'
import { getAllowedSettingSources, setAllowedSettingSources } from '../../bootstrap/state.js'
import { convertToSandboxRuntimeConfig } from './sandbox-adapter.js'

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
