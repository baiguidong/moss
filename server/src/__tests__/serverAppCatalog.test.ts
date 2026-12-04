import { expect, test } from 'bun:test'
import { createPublicKey, generateKeyPairSync, sign, verify } from 'node:crypto'
import { credentialFields, missingCredentials } from '../../../shared/serverAppCredentials'
import { readSignedCatalog, releaseSchema } from '../serverApps/market.js'

test('static catalog and HTTP header catalogs verify over the same publisher bytes', () => {
  const { privateKey } = generateKeyPairSync('ed25519')
  const key = createPublicKey(privateKey)
  const catalog = '{ "schemaVersion": 2, "apps": [] }\n'
  const bytes = Buffer.from(catalog)
  const signature = sign(null, bytes, privateKey).toString('base64')
  const envelope = (value: string) => Buffer.from(JSON.stringify({ catalog: value, signature }))
  for (const result of [readSignedCatalog(envelope(catalog), null), readSignedCatalog(bytes, signature)]) {
    expect(verify(null, result.bytes, key, Buffer.from(result.signature, 'base64'))).toBe(true)
  }
  const changed = readSignedCatalog(envelope(catalog.trim()), null)
  expect(verify(null, changed.bytes, key, Buffer.from(changed.signature, 'base64'))).toBe(false)
  expect(() => readSignedCatalog(bytes, null)).toThrow('签名文件无效')
})

test('signed credential declarations preserve legacy defaults and isolate fields by release', () => {
  const legacy = releaseSchema.parse({ id: 'test', version: '1', executionTarget: 'server', displayName: 'Test',
    description: '', adapter: 'test', tools: [], prompts: [], skills: [] })
  expect(credentialFields(legacy).map(field => field.key)).toEqual(['key'])
  expect(credentialFields({ ...legacy, artifact: {}, adapter: 'node/mcp-no-credentials' })).toEqual([])
  const fields = [{ key: 'EXPENSE_KEY', label: '报销密钥' }, { key: 'REPORT_TOKEN', label: '报表密钥', required: false }]
  const release = releaseSchema.parse({ ...legacy, credentialFields: fields })
  expect(missingCredentials(release, ['key'])).toEqual([fields[0]!])
  expect(missingCredentials(release, ['EXPENSE_KEY'])).toEqual([])
  for (const credentialFields of [[fields[0], fields[0]], [{ key: 'bad-key', label: 'Key' }], []])
    expect(releaseSchema.safeParse({ ...legacy, credentialFields }).success).toBe(false)
})
