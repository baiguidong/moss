import { expect, test } from 'bun:test'
import { createPublicKey, generateKeyPairSync, sign, verify } from 'node:crypto'
import { readSignedCatalog } from '../serverApps/market.js'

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
