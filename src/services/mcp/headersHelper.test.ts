import { expect, test } from 'bun:test'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { getMcpHeadersFromHelper } from './headersHelper.js'

test('a plugin header helper receives context without inheriting test credentials from execa', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'moss-mcp-headers-'))
  const path = join(dir, 'helper.cjs')
  const prev = process.env.MOSS_TEST_HELPER_TOKEN
  const publicValue = process.env.MOSS_TEST_HELPER_PUBLIC
  try {
    process.env.MOSS_TEST_HELPER_TOKEN = 'test-only'
    process.env.MOSS_TEST_HELPER_PUBLIC = 'hello'
    writeFileSync(path, `
      console.log(JSON.stringify({
        tokenPresent: String('MOSS_TEST_HELPER_TOKEN' in process.env),
        server: process.env.CLAUDE_CODE_MCP_SERVER_NAME,
        publicValue: process.env.MOSS_TEST_HELPER_PUBLIC,
      }))
    `)
    const config = {
      type: 'http' as const,
      url: 'http://127.0.0.1:1',
      scope: 'dynamic',
      pluginSource: 'fixture',
      headersHelper: `node "${path}"`,
    }
    expect(await getMcpHeadersFromHelper('fixture', config)).toEqual({
      tokenPresent: 'false', server: 'fixture', publicValue: 'hello',
    })
  } finally {
    if (prev === undefined) delete process.env.MOSS_TEST_HELPER_TOKEN
    else process.env.MOSS_TEST_HELPER_TOKEN = prev
    if (publicValue === undefined) delete process.env.MOSS_TEST_HELPER_PUBLIC
    else process.env.MOSS_TEST_HELPER_PUBLIC = publicValue
    rmSync(dir, { recursive: true, force: true })
  }
})
