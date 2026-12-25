import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { generateKeyPairSync, sign } from 'node:crypto'
import { createAppMarketplaceService } from '../src/apps/app-marketplace.mjs'
import { createConnectorToolManifest } from '../../packages/app-runtime/src/packages/connector-app.mjs'
import { createAppSignaturePayload, createPackageChecksums } from '../../packages/app-runtime/src/packages/index.mjs'
import { stageConnector } from '../src/apps/connector-catalog.mjs'
import { createAppServiceStorage } from '../src/apps/app-service-storage.mjs'

test('catalog services do not inherit credentials from old App identities', async t => {
  const mossHome = await fs.mkdtemp(path.join(os.tmpdir(), 'connector-credentials-'))
  t.after(() => fs.rm(mossHome, { recursive: true, force: true }))
  const storage = createAppServiceStorage({ mossHome })
  const old = storage.credentialsForApp('moss.demo')
  const credentials = value => ({ connectorFields: { demo: { token: { value } } }, mcpAccessTokens: {} })
  old.write(credentials('old-test-value'))
  const current = storage.credentialsForApp('moss.connector.demo')
  assert.deepEqual(current.read(), {})
  current.write(credentials('new-test-value'))
  assert.equal(old.read().connectorFields.demo.token.value, 'old-test-value')
  assert.equal(current.read().connectorFields.demo.token.value, 'new-test-value')
})

test('signed catalog enables a single MCP without a ZIP and rejects altered data', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'connector-market-'))
  t.after(() => fs.rm(root, { recursive: true, force: true }))
  const { publicKey, privateKey } = generateKeyPairSync('ed25519')
  const signature = { schemaVersion: 1, algorithm: 'ed25519', publisherId: 'moss', keyId: 'release-1' }
  const definition = { schemaVersion: 1, id: 'moss.connector.demo', version: '1.0.0', displayName: 'Demo', category: 'development',
    publisher: { id: 'moss', name: 'Moss' }, connector: { id: 'demo', name: 'Demo' },
    mcp: { mcpServers: { demo: { type: 'http', url: 'https://example.org/mcp' } } } }
  const manifest = createConnectorToolManifest(definition)
  const files = { 'app.moss.json': manifest, 'connector/connector.json': definition.connector, 'connector/mcp.json': definition.mcp }
  const entry = { files, signature, market: { platforms: ['linux-x64'], categories: ['开发工具'] } }
  const source = path.join(root, 'source')
  await stageConnector({ entry }, source)
  signature.signature = sign(null, createAppSignaturePayload(manifest, await createPackageChecksums(source), signature), privateKey).toString('base64')
  const catalog = JSON.stringify({ format: 'moss.connectors/v1', entries: [entry] })
  const envelope = { catalog, signature: sign(null, Buffer.from(catalog), privateKey).toString('base64') }
  const index = { schemaVersion: 1, catalogId: 'market', displayName: 'Market', generatedAt: new Date().toISOString(),
    apps: [], connectors: 'connectors.json' }
  const indexUrl = 'https://market.example.org/index.json'
  const requests = []
  let activated = false
  const options = { platform: 'linux-x64', indexUrl, cachePath: path.join(root, 'cache'),
    trustedPublishers: { moss: { keys: { 'release-1': publicKey } } },
    download: async url => { requests.push(url); return Buffer.from(JSON.stringify(url === indexUrl ? index : envelope)) },
    getInstalledApps: async () => [], getRuntime: () => ({ getInstallation: () => null, registerInstalled: () => { activated = true } }),
    confirmInstallation: async () => true,
    installPackage: async dir => assert.deepEqual(JSON.parse(await fs.readFile(path.join(dir, 'connector/mcp.json'))), definition.mcp),
  }
  const service = createAppMarketplaceService(options)
  const result = await service.list()
  assert.equal(result.apps[0].latest.connector, true)
  assert.equal(JSON.stringify(result).includes('https://example.org/mcp'), false)
  assert.equal(activated, false)
  assert.equal((await service.install({ appId: manifest.id })).ok, true)
  assert.equal(activated, true)
  assert.deepEqual(requests, [indexUrl, 'https://market.example.org/connectors.json'])
  envelope.catalog += ' '
  const stale = await service.list({ forceRefresh: true })
  assert.match(stale.warning, /签名/)
  assert.equal(stale.apps.length, 1)
  const fresh = createAppMarketplaceService({ ...options, cachePath: path.join(root, 'other') })
  assert.equal((await fresh.list()).apps.length, 0)
  await assert.rejects(fresh.install({ appId: manifest.id }), /not present/)
  const assets = { sha256: 'a'.repeat(64), size: 3 }
  await assert.rejects(stageConnector({ entry: { ...entry, assets }, url: indexUrl },
    path.join(root, 'tampered'), async () => Buffer.from('bad')), /资源校验失败/)
})
