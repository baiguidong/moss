import { expect, test } from 'bun:test'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runWithCwdOverride } from '../../utils/cwd.js'
import { addMcpConfig, removeMcpConfig } from './config.js'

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
