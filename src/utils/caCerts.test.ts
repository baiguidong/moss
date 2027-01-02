import { afterEach, describe, expect, test } from 'bun:test'
import {
  clearCACertsCache,
  getCACertStorePreference,
} from './caCerts.js'

const originalStore = process.env.CLAUDE_CODE_CERT_STORE

afterEach(() => {
  if (originalStore === undefined) delete process.env.CLAUDE_CODE_CERT_STORE
  else process.env.CLAUDE_CODE_CERT_STORE = originalStore
  clearCACertsCache()
})

describe('CA certificate store selection', () => {
  test('defaults to the system certificate store', () => {
    expect(getCACertStorePreference({})).toBe('system')
  })

  test('allows explicitly opting into bundled roots', () => {
    expect(getCACertStorePreference({ CLAUDE_CODE_CERT_STORE: 'bundled' })).toBe(
      'bundled',
    )
    expect(getCACertStorePreference({ CLAUDE_CODE_CERT_STORE: ' BUNDLED ' })).toBe(
      'bundled',
    )
  })

  test('treats unknown values as the safe system default', () => {
    expect(getCACertStorePreference({ CLAUDE_CODE_CERT_STORE: 'custom' })).toBe(
      'system',
    )
  })
})
