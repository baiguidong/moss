import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { AuthServiceError } from '../auth/service.js'

// Preview through the same MCP gateway, identity and published capability policy as a conversation.
export async function previewServerApp(endpoint: URL, token: string, input: Record<string, unknown>) {
  const kind = input.kind
  if (kind !== 'connection' && kind !== 'skill' && kind !== 'prompt')
    throw new AuthServiceError(400, '不支持的预览类型')
  const client = new Client({ name: 'moss-admin-preview', version: '1.0.0' })
  const transport = new StreamableHTTPClientTransport(endpoint, {
    requestInit: { headers: { authorization: 'Bearer ' + token }, redirect: 'error' },
  })
  const options = { signal: AbortSignal.timeout(15000) }
  try {
    await client.connect(transport, options)
    if (kind === 'connection') {
      await client.ping(options)
      const server = client.getServerVersion()
      return { text: ['MCP 连接正常', server?.name, server?.version].filter(Boolean).join(' · ') }
    }
    if (kind === 'skill') {
      const { contents } = await client.readResource({ uri: String(input.target) }, options)
      const text = contents.flatMap((item) => ('text' in item ? [item.text] : [])).join('\n')
      return { text: text || '资源没有文本内容' }
    }
    const { messages } = await client.getPrompt({ name: String(input.target) }, options)
    const text = messages
      .flatMap((item) => (item.content.type === 'text' ? [item.content.text] : []))
      .join('\n')
    return { text: text || '模板没有文本内容' }
  } catch {
    throw new AuthServiceError(502, 'MCP 预览失败，请检查应用的服务连接、企业 Key 和访问范围。')
  } finally {
    await client.close()
  }
}
