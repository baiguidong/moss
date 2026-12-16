import { expect, test } from 'bun:test'
import { execFileSync } from 'node:child_process'
import { lstat, mkdtemp, readFile, rm, symlink, unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { getCurrentProjectConfig } from '../../utils/config.js'
import { runWithCwdOverride } from '../../utils/cwd.js'
import {
  addMcpConfig,
  isMcpServerDisabled,
  parseMcpConfigFromFilePath,
  removeMcpConfig,
  setMcpServerEnabled,
} from './config.js'

test('MCP toggles ignore non-array disable lists and repair them on explicit changes', () => {
  const config = getCurrentProjectConfig()
  const original = config.disabledMcpServers
  try {
    for (const invalid of [{}, 1, 'fixture-extra', null, false]) {
      Object.assign(config, { disabledMcpServers: invalid })
      expect(isMcpServerDisabled('fixture')).toBe(false)
      expect(Object.is(config.disabledMcpServers, invalid)).toBe(true)
      setMcpServerEnabled('fixture', true)
      expect(config.disabledMcpServers).toEqual([])
      Object.assign(config, { disabledMcpServers: invalid })
      setMcpServerEnabled('fixture', false)
      expect(config.disabledMcpServers).toEqual(['fixture'])
    }
    delete config.disabledMcpServers
    setMcpServerEnabled('fixture', true)
    expect(config.disabledMcpServers).toBeUndefined()
    const valid = ['fixture-extra', 'fixture']
    config.disabledMcpServers = valid
    expect(isMcpServerDisabled('fixture')).toBe(true)
    setMcpServerEnabled('fixture', false)
    expect(config.disabledMcpServers).toBe(valid)
    setMcpServerEnabled('fixture', true)
    expect(config.disabledMcpServers).toEqual(['fixture-extra'])
    expect(isMcpServerDisabled('fixture')).toBe(false)
  } finally {
    if (original === undefined) delete config.disabledMcpServers
    else config.disabledMcpServers = original
  }
})

test('discovered MCP configs enforce the project edit size limit, dynamic inputs are separate', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'moss-mcp-config-size-'))
  const filePath = join(dir, '.mcp.json')
  const parse = (scope: 'project' | 'dynamic') => parseMcpConfigFromFilePath({ filePath, scope, expandVars: false })
  try {
    const content = '{"mcpServers":{}}'.padEnd(2 * 1024 * 1024)
    await writeFile(filePath, content)
    expect(parse('project').config).toEqual({ mcpServers: {} })
    await writeFile(filePath, content + ' ')
    expect(parse('project').errors[0]?.message).toContain('2097152 bytes')
    expect(parse('dynamic').config).toEqual({ mcpServers: {} })
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test.skipIf(process.platform === 'win32')('MCP discovery and edits refuse pipes and devices, preserving ordinary symlinks', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'moss-mcp-config-kind-'))
  const filePath = join(dir, '.mcp.json')
  const parse = () => parseMcpConfigFromFilePath({ filePath, scope: 'project', expandVars: false })
  try {
    const regular = join(dir, 'regular')
    await writeFile(regular, '{"mcpServers":{}}')
    await symlink(regular, filePath)
    expect(parse().config).toEqual({ mcpServers: {} })
    await unlink(filePath)
    await runWithCwdOverride(dir, async () => {
      for (const kind of ['fifo', 'device']) {
        if (kind === 'fifo') execFileSync('mkfifo', [filePath])
        else await symlink('/dev/null', filePath)
        const original = await lstat(filePath)
        expect(parse().errors[0]?.suggestion).toContain('plain JSON file')
        await expect(addMcpConfig('fixture', { command: 'test', args: [] }, 'project')).rejects.toThrow('non-regular file')
        await expect(removeMcpConfig('fixture', 'project')).rejects.toThrow('non-regular file')
        expect((await lstat(filePath)).ino).toBe(original.ino)
        await unlink(filePath)
      }
    })
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('project MCP edits preserve unrelated raw settings and refuse malformed files', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'moss-project-mcp-'))
  const file = join(dir, '.mcp.json')
  const initial = {
    $schema: './local-schema.json',
    servers: { editor: {} },
    mcpServers: {
      existing: { command: '${MOSS_TEST_COMMAND:-original}', note: 'keep' },
      unrecognized: { type: 'future-transport' },
    },
  }
  const server = { command: 'fixture', args: [] }
  try {
    await runWithCwdOverride(dir, async () => {
      await writeFile(file, JSON.stringify(initial))
      await addMcpConfig('fixture', server, 'project')
      expect(JSON.parse(await readFile(file, 'utf8'))).toEqual({
        ...initial, mcpServers: { ...initial.mcpServers, fixture: server },
      })
      await removeMcpConfig('fixture', 'project')
      expect(JSON.parse(await readFile(file, 'utf8'))).toEqual(initial)
      await expect(addMcpConfig('unrecognized', server, 'project')).rejects.toThrow('already exists')

      for (const malformed of ['{"unfinished":', 'null', '[]', '{"mcpServers":null}']) {
        await writeFile(file, malformed)
        await expect(addMcpConfig('fixture', server, 'project')).rejects.toThrow('malformed')
        await expect(removeMcpConfig('fixture', 'project')).rejects.toThrow('malformed')
        expect(await readFile(file, 'utf8')).toBe(malformed)
      }
    })
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('adding a server refuses a flat plugin server list until its owner chooses a format', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'moss-flat-mcp-'))
  const file = join(dir, '.mcp.json')
  const server = { command: 'fixture', args: [] }
  try {
    await runWithCwdOverride(dir, async () => {
      const flat = { note: 'keep', original: { command: 'original' } }
      const text = JSON.stringify(flat)
      await writeFile(file, text)
      await expect(addMcpConfig('fixture', server, 'project')).rejects.toThrow('it lists servers at the top level')
      expect(await readFile(file, 'utf8')).toBe(text)
      await writeFile(file, JSON.stringify({ ...flat, mcpServers: {} }))
      await addMcpConfig('fixture', server, 'project')
      expect(JSON.parse(await readFile(file, 'utf8'))).toEqual({ ...flat, mcpServers: { fixture: server } })
    })
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
