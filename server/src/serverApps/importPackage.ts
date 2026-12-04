import type { IncomingMessage } from 'node:http'
import { AuthServiceError } from '../auth/service.js'
import type { Database } from '../model/database.js'
import { market, releaseSchema } from './market.js'

export async function importPackage(req: IncomingMessage, db: Database) {
  const host = process.env.MOSS_SERVER_APP_HOST_URL
  if (!host) throw new AuthServiceError(503, '应用容器宿主未配置')
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > 10 * 1024 * 1024) throw new AuthServiceError(413, 'ZIP 最大为 10 MiB')
    chunks.push(chunk)
  }
  const res = await fetch(new URL('/packages/import', host), {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(60_000),
    headers: { authorization: 'Bearer ' + process.env.MOSS_SERVER_APP_GATEWAY_SECRET, 'content-type': 'application/zip' },
    body: Buffer.concat(chunks),
  })
  if (!res.ok) throw new AuthServiceError(res.status, res.status === 400 ? '服务端 ZIP 应包含 server.mjs，可附带有效的 release.json' : '无法导入安装包')
  const { sha256, manifest } = await res.json() as { sha256: string; manifest: Record<string, unknown> | null }
  if (!manifest) {
    const releases = (await market(db, true)).apps.filter(r => r.artifact?.sha256 === sha256 && r.artifact.size === size)
    if (releases.length !== 1) throw new AuthServiceError(400, '无法从市场唯一识别此 ZIP，请在包内提供 release.json')
    return releases[0]!
  }
  // Uploaded code always runs in its own Node container, using only its own instance credentials.
  if (!['node/mcp', 'node/mcp-no-credentials'].includes(String(manifest.adapter)))
    throw new AuthServiceError(400, '服务端 ZIP 需要 Node MCP 适配器')
  const parsed = releaseSchema.safeParse({ tools: [], prompts: [], skills: [], description: '', ...manifest,
    artifact: { runtime: 'node', url: 'moss-upload:' + sha256, sha256, size } })
  if (!parsed.success) throw new AuthServiceError(400, 'release.json 中的应用信息或能力声明无效')
  return parsed.data
}
