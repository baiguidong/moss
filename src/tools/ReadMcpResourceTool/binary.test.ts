import { expect, test } from 'bun:test'
import { readFile, unlink } from 'node:fs/promises'
import type { ToolUseContext } from '../../Tool.js'
import { ReadMcpResourceTool } from './ReadMcpResourceTool.js'

test('resource read receipts report the recognized type and preserve PDF bytes', async () => {
  const uri = 'sample://file'
  const bytes = Buffer.from('%PDF-1.7\nfixture\n%%EOF')
  const client = {
    name: 'local', type: 'connected', config: { type: 'sdk' }, capabilities: { resources: {} },
    client: { request: async () => ({
      contents: [{ uri, mimeType: 'application/octet-stream', blob: bytes.toString('base64') }],
    }) },
  }
  const ctx = { options: { mcpClients: [client] } } as unknown as ToolUseContext
  const { data } = await ReadMcpResourceTool.call({ server: 'local', uri }, ctx)
  const resource = data.contents[0]!
  if (!resource.blobSavedTo) throw new Error('Missing PDF')
  try {
    expect(resource.mimeType).toBe('application/pdf')
    expect(resource.blobSavedTo).toEndWith('.pdf')
    expect(await readFile(resource.blobSavedTo)).toEqual(bytes)
  } finally {
    await unlink(resource.blobSavedTo)
  }
})
