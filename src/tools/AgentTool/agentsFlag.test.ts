import { expect, test } from 'bun:test'
import { mkdtemp, realpath, rm, symlink, truncate, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseAgentsFlag } from './agentsFlag.js'
import {
  getFlagAgentsFilePaths,
  getFlagMcpFilePaths,
  setFlagAgentsFilePaths,
  setFlagMcpFilePaths,
} from '../../bootstrap/state.js'
import { checkPathSafetyForAutoEdit } from '../../utils/permissions/filesystem.js'
import { convertToSandboxRuntimeConfig } from '../../utils/sandbox/sandbox-adapter.js'
import { parseAgentsFromJson, validateAgentsFlag } from './loadAgentsDir.js'

test('agent CLI rejects invalid entries together and keeps empty prompts', () => {
  const valid = { description: 'fixture', prompt: '' }
  expect(validateAgentsFlag({ ok: valid })).toBeNull()
  expect(parseAgentsFromJson({ ok: valid })[0]?.agentType).toBe('ok')
  expect(validateAgentsFlag({ ok: valid, bad: { description: 'bad' } })).toContain('bad.prompt')
  expect(validateAgentsFlag({ '-name': valid })).toContain('must not start')
  expect(validateAgentsFlag({ ok: { ...valid, description: '' } })).toContain('ok.description')
  expect(validateAgentsFlag([])).toContain('record')
  expect(validateAgentsFlag(null)).toContain('invalid JSON')
  expect(validateAgentsFlag({})).toBeNull()
})

test('unavailable auto mode inherits session permissions in agent definitions', () => {
  const entry = { description: 'fixture', prompt: '', permissionMode: 'auto' }
  expect(validateAgentsFlag({ agent: entry })).toBeNull()
  expect(parseAgentsFromJson({ agent: entry })[0]).not.toHaveProperty('permissionMode')
  expect(parseAgentsFromJson({ agent: { ...entry, permissionMode: 'plan' } })[0]?.permissionMode).toBe('plan')
  expect(validateAgentsFlag({ agent: { ...entry, permissionMode: 'invalid' } })).toContain('permissionMode')
})

test('agent CLI bounds diagnostics and strips control characters', () => {
  const defs = Object.fromEntries(Array.from({ length: 24 }, (_, i) => ['a\n' + i, {}]))
  const error = validateAgentsFlag(defs)
  expect(error?.split('\n')).toHaveLength(21)
  expect(error).toContain('28 more')
})

test('agent files require print mode, preserve BOM JSON and validate on resume', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'agent-config-'))
  const path = join(dir, 'agents.json')
  const previous = getFlagAgentsFilePaths()
  const options = { print: true, resume: false }
  try {
    await expect(parseAgentsFlag(path, options)).rejects.toThrow('file not found')
    await expect(parseAgentsFlag(dir, options)).rejects.toThrow('Error reading')
    const defs = { ok: { description: 'test', prompt: '' } }
    await writeFile(path, '\uFEFF' + JSON.stringify(defs))
    expect(await parseAgentsFlag(path, options)).toEqual(defs)
    await expect(parseAgentsFlag(path, { ...options, print: false })).rejects.toThrow('--print')
    await writeFile(path, '{"bad":{}}')
    await expect(parseAgentsFlag(path, { ...options, resume: true })).rejects.toThrow('bad.prompt')
    await truncate(path, 256 * 1024 * 1024 + 1)
    await expect(parseAgentsFlag(path, options)).rejects.toThrow('larger than 256 MiB')
  } finally {
    setFlagAgentsFilePaths(previous)
    await rm(dir, { recursive: true, force: true })
  }
})

test('all MCP launch files remain protected alongside the agent launch file', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'mcp-path-'))
  const previous = getFlagMcpFilePaths()
  const agents = getFlagAgentsFilePaths()
  try {
    const paths = [join(dir, 'mcp.json'), join(dir, 'other.json')]
    const agent = join(dir, 'agents.json')
    setFlagMcpFilePaths([...paths, paths[0]!])
    setFlagAgentsFilePaths([agent])
    expect(getFlagMcpFilePaths()).toEqual(paths)
    const blocked = convertToSandboxRuntimeConfig({}).filesystem.denyWrite
    for (const item of [...paths, agent]) {
      expect(checkPathSafetyForAutoEdit(item).safe).toBe(false)
      expect(blocked).toContain(item)
    }
    expect(checkPathSafetyForAutoEdit(join(dir, 'copy.json')).safe).toBe(true)
  } finally {
    setFlagMcpFilePaths(previous)
    setFlagAgentsFilePaths(agents)
    await rm(dir, { recursive: true, force: true })
  }
})

test('agent launch file and its real path are protected independently of ordinary files', async () => {
  const previous = getFlagAgentsFilePaths()
  const dir = await mkdtemp(join(tmpdir(), 'agent-path-'))
  try {
    const path = join(dir, 'agents.json')
    const alias = join(dir, 'alias.json')
    await writeFile(path, '{}')
    await symlink(path, alias)
    await parseAgentsFlag(alias, { print: true, resume: false })
    const blocked = convertToSandboxRuntimeConfig({}).filesystem.denyWrite
    for (const file of [alias, await realpath(path)]) {
      expect(checkPathSafetyForAutoEdit(file).safe).toBe(false)
      expect(blocked).toContain(file)
    }
    expect(checkPathSafetyForAutoEdit(join(dir, 'copy.json')).safe).toBe(true)
  } finally {
    setFlagAgentsFilePaths(previous)
    await rm(dir, { recursive: true, force: true })
  }
})
