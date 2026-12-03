import { createHash, createPublicKey, verify } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { z } from 'zod/v4'
import { AuthServiceError } from '../auth/service.js'
import type { Database } from '../model/database.js'

const name = z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/)
const skill = z.object({ name: z.string().min(1).max(100), uri: z.string().url().max(256) })
const common = z.object({
  id: z.string().regex(/^[a-z0-9.-]{1,100}$/),
  version: z.string().min(1).max(32),
  executionTarget: z.literal('server'),
  displayName: z.string().min(1).max(100),
  description: z.string().max(300),
  adapter: z.string().regex(/^[a-z0-9/-]{1,80}$/),
})
const capabilities = common
  .extend({
    tools: z.array(name).max(64),
    prompts: z.array(z.string().min(1).max(80)).max(64),
    skills: z.array(skill).max(32),
  })
  .strict()
const legacy = common.extend({ tool: name, prompt: z.string().max(80), skill }).strict()
export const releaseSchema = z
  .union([capabilities, legacy])
  .transform((r) => {
    if ('tools' in r) return r
    const { tool, prompt, skill, ...metadata } = r
    return { ...metadata, tools: [tool], prompts: [prompt], skills: [skill] }
  })
  .refine((r) => [r.tools, r.prompts, r.skills.map((s) => s.uri)].every((a) => new Set(a).size === a.length))
export type Release = z.infer<typeof releaseSchema>
export const parseSnapshot = (json: unknown) => releaseSchema.parse(JSON.parse(String(json)))
export const digest = (value: string) => createHash('sha256').update(value).digest('hex')

function check(bytes: Buffer, signature: string, keys: string[]) {
  if (
    !keys.some((pem) => {
      const key = createPublicKey(pem)
      return key.asymmetricKeyType === 'ed25519' && verify(null, bytes, key, Buffer.from(signature, 'base64'))
    })
  )
    throw new AuthServiceError(502, '应用市场签名无效')
  try {
    const { apps } = z
      .object({ schemaVersion: z.union([z.literal(1), z.literal(2)]), apps: z.array(releaseSchema).max(500) })
      .parse(JSON.parse(bytes.toString()))
    if (new Set(apps.map((r) => JSON.stringify([r.id, r.version]))).size !== apps.length) throw Error()
    return apps
  } catch {
    throw new AuthServiceError(502, '应用市场发行清单无效')
  }
}

export async function market(db: Database, allowOffline = false) {
  const url = process.env.MOSS_SERVER_APP_MARKET_URL
  const file = process.env.MOSS_SERVER_APP_MARKET_PUBLIC_KEY_FILE
  if (!url || !file) return { apps: [], offline: false }
  const keys =
    (await readFile(file, 'utf8')).match(/-----BEGIN PUBLIC KEY-----[\s\S]*?-----END PUBLIC KEY-----/g) || []
  const source = digest(url)
  let response: Response
  let bytes: Buffer
  try {
    response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(5000) })
    if (response.status >= 500) throw Error()
    if (!response.ok || !response.body) throw new AuthServiceError(502, '应用市场拒绝请求')
    const reader = response.body.getReader()
    const chunks: Uint8Array[] = []
    let size = 0
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.length
      if (size > 512 * 1024) {
        await reader.cancel()
        throw new AuthServiceError(502, '应用市场索引过大')
      }
      chunks.push(value)
    }
    bytes = Buffer.concat(chunks)
  } catch (error) {
    if (error instanceof AuthServiceError) throw error
    if (allowOffline) {
      const row = await db.prepare('SELECT * FROM server_app_market WHERE source=?').get(source)
      if (row)
        return {
          apps: check(Buffer.from(String(row.catalog)), String(row.signature), keys),
          offline: true,
          verifiedAt: Number(row.verified_at),
        }
    }
    throw new AuthServiceError(503, '企业应用市场暂不可用')
  }
  const signature = response.headers.get('x-moss-signature') || ''
  const apps = check(bytes, signature, keys)
  const verifiedAt = Date.now()
  await db.transaction(async () => {
    const known = await db
      .prepare('SELECT product,version,digest FROM server_app_release_hashes WHERE source=?')
      .all(source)
    const pins = new Map(known.map((r) => [JSON.stringify([r.product, r.version]), String(r.digest)]))
    for (const release of apps) {
      const fingerprint = digest(JSON.stringify(release))
      const pinned = pins.get(JSON.stringify([release.id, release.version]))
      if (pinned && pinned !== fingerprint) throw new AuthServiceError(502, '已发行的版本内容发生变化')
      if (!pinned)
        await db
          .prepare('INSERT INTO server_app_release_hashes VALUES (?,?,?,?)')
          .run(source, release.id, release.version, fingerprint)
    }
    await db
      .prepare(
        db.sql(
          'INSERT INTO server_app_market VALUES (?,?,?,?) ON CONFLICT(source) DO UPDATE SET catalog=excluded.catalog,signature=excluded.signature,verified_at=excluded.verified_at',
          'INSERT INTO server_app_market VALUES (?,?,?,?) ON DUPLICATE KEY UPDATE catalog=VALUES(catalog),signature=VALUES(signature),verified_at=VALUES(verified_at)',
        ),
      )
      .run(source, bytes.toString(), signature, verifiedAt)
  })
  return { apps, offline: false, verifiedAt }
}
