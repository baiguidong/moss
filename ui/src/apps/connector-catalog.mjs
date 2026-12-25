import { createHash, verify } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { promisify } from 'node:util'
import { gunzip } from 'node:zlib'
import { writePackageChecksums } from '../../../packages/app-runtime/src/packages/index.mjs'

const decompress = promisify(gunzip)
const maxAssets = 32 * 1024 * 1024
const validDigest = value => /^[a-f0-9]{64}$/.test(value)
const directory = 'connector-assets/'
const configNames = new Set(['app.moss.json', 'connector/connector.json', 'connector/mcp.json',
  'connector/cli.json', 'connector/token-schema.json', 'mcp.json'])

export function readConnectorCatalog(envelope, trusted, url) {
  const publisher = trusted instanceof Map ? trusted.get('moss') : trusted.moss
  const key = publisher?.keys?.['release-1'] ?? publisher?.['release-1'] ?? publisher
  if (!key || typeof envelope?.catalog !== 'string' || !verify(null, Buffer.from(envelope.catalog), key,
    Buffer.from(envelope.signature || '', 'base64'))) throw new Error('连接器目录签名无效')
  const catalog = JSON.parse(envelope.catalog)
  if (catalog.format !== 'moss.connectors/v1' || !Array.isArray(catalog.entries)
    || catalog.entries.length > 5000) throw new Error('连接器目录格式无效')
  const ids = new Set()
  const services = new Set()
  return catalog.entries.map(entry => {
    const { files, assets, signature, icon, market } = entry
    const manifest = files['app.moss.json']
    const { id, version, displayName, publisher, category, hostApi, permissions, keywords } = manifest
    const discovery = entry.discovery
    const service = manifest.connectorApp?.id ?? id.slice('moss.connector.'.length)
    if (!/^[a-z0-9][a-z0-9._-]*$/.test(service) || id !== 'moss.connector.' + service) {
      throw new Error('连接器标识无效 ' + id)
    }
    if (ids.has(id) || services.has(service) || publisher?.id !== 'moss' || signature.publisherId !== 'moss'
      || signature.keyId !== 'release-1' || (!manifest.connectorApp && !manifest.mcpApp)
      || Object.keys(files).some(name => !configNames.has(name))
      || (assets && (!validDigest(assets.sha256) || !Number.isSafeInteger(assets.size) || assets.size <= 0 || assets.size > maxAssets))
      || (icon && !/^[a-f0-9]{64}\.(svg|png|webp|jpg)$/.test(icon))) throw new Error('连接器目录条目无效 ' + id)
    ids.add(id)
    services.add(service)
    const latest = { version, hostApi, permissions, platforms: market.platforms, connector: true,
      artifact: null, publishedAt: catalog.generatedAt, releaseNotes: '' }
    const summary = { id, displayName, publisher, category, discovery, keywords: keywords || [],
      categories: market.categories, featured: Boolean(market.featured), summary: market.summary || manifest.description || displayName,
      iconUrl: icon ? new URL(directory + icon, url).href : '', detailUrl: url, latestVersion: version, latest }
    const detail = { ...summary, schemaVersion: 1, description: market.description || manifest.description,
      homepage: market.homepage || '', repository: market.repository || '', license: market.license || '', versions: [latest] }
    return { summary, detail, entry, url }
  })
}

export async function stageConnector({ entry, url }, root, download, onProgress) {
  const { files, assets, signature } = entry
  await fs.mkdir(root)
  async function write(name, data) {
    if (name.split('/').some(part => !part || part === '.' || part === '..' || /[\\:\0]/.test(part))) {
      throw new Error('连接器资源路径无效')
    }
    const target = path.join(root, name)
    await fs.mkdir(path.dirname(target), { recursive: true })
    await fs.writeFile(target, data, { flag: 'wx', mode: 0o600 })
  }
  for (const [name, value] of Object.entries({ ...files, 'app-signature.json': signature })) {
    await write(name, JSON.stringify(value, null, 2) + '\n')
  }
  if (assets) {
    const bytes = await download(new URL(directory + assets.sha256 + '.bin', url).href,
      { maxBytes: assets.size, onProgress, userAgent: 'Moss-AppMarket/1.0' })
    if (bytes.length !== assets.size || createHash('sha256').update(bytes).digest('hex') !== assets.sha256) {
      throw new Error('连接器资源校验失败')
    }
    const resources = JSON.parse(await decompress(bytes, { maxOutputLength: 64 * 1024 * 1024 }))
    if (Object.keys(resources).length > 10000) throw new Error('连接器资源过多')
    for (const [name, base64] of Object.entries(resources)) await write(name, Buffer.from(base64, 'base64'))
  }
  await writePackageChecksums(root)
}
