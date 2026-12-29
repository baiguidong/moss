import { expect, spyOn, test } from 'bun:test'
import * as secureStorage from '../../utils/secureStorage/index.js'
import { getServerKey, McpAuthProvider } from './auth.js'

test('MCP refresh waits for half a short lifetime and keeps the five-minute cap', async () => {
  let store = {}
  using storage = spyOn(secureStorage, 'getSecureStorage').mockReturnValue({
    read: () => store,
    readAsync: async () => store,
    update: (data: object) => {
      store = data
      return { success: true }
    },
  } as ReturnType<typeof secureStorage.getSecureStorage>)
  const now = Date.now()
  using clock = spyOn(Date, 'now').mockReturnValue(now)
  const config = { type: 'http' as const, url: 'http://localhost' }
  const provider = new McpAuthProvider('example', config, 'http://localhost')
  const token = { access_token: 'fixture', refresh_token: 'fixture', token_type: 'Bearer' }
  using refresh = spyOn(provider, 'refreshAuthorization').mockResolvedValue(token)
  await provider.saveTokens({ ...token, expires_in: 300 })
  await provider.tokens()
  clock.mockReturnValue(now + 149_999)
  await provider.tokens()
  expect(refresh).not.toHaveBeenCalled()
  clock.mockReturnValue(now + 150_000)
  await provider.tokens()
  expect(refresh).toHaveBeenCalledTimes(1)

  clock.mockReturnValue(now)
  await provider.saveTokens({ ...token, expires_in: 3600 })
  clock.mockReturnValue(now + 3_299_999)
  await provider.tokens()
  expect(refresh).toHaveBeenCalledTimes(1)
  clock.mockReturnValue(now + 3_300_000)
  await provider.tokens()
  expect(refresh).toHaveBeenCalledTimes(2)

  clock.mockReturnValue(now)
  store = {
    mcpOAuth: {
      [getServerKey('example', config)]: {
        expiresAt: now + 240_000, accessToken: 'fixture', refreshToken: 'fixture',
      },
    },
  }
  await provider.tokens()
  expect(refresh).toHaveBeenCalledTimes(3)
})

test('MCP refresh does not use the token when the refresh lock fails', async () => {
  const lockfile = await import('../../utils/lockfile.js')
  using lock = spyOn(lockfile, 'lock').mockRejectedValue(Object.assign(new Error('locked'), { code: 'EACCES' }))
  const provider = new McpAuthProvider('lock', { type: 'http', url: 'http://localhost' })
  using storage = spyOn(secureStorage, 'getSecureStorage').mockReturnValue({
    read: () => ({}),
  } as ReturnType<typeof secureStorage.getSecureStorage>)
  using refresh = spyOn(provider as unknown as { _doRefresh: () => Promise<undefined> }, '_doRefresh')
    .mockResolvedValue(undefined)
  await provider.refreshAuthorization('fixture')
  expect(lock).toHaveBeenCalled()
  expect(refresh).not.toHaveBeenCalled()
})

test('an insufficient_scope challenge requires consent even for a granted scope', async () => {
  let value = {}
  using storage = spyOn(secureStorage, 'getSecureStorage').mockReturnValue({
    read: () => value,
    readAsync: async () => value,
    update: data => { value = data; return { success: true } },
  } as ReturnType<typeof secureStorage.getSecureStorage>)
  const provider = new McpAuthProvider('step-up', { type: 'http', url: 'http://localhost' })
  await provider.saveTokens({
    access_token: 'fixture', refresh_token: 'fixture', token_type: 'Bearer',
    expires_in: 3600, scope: 'read',
  })
  expect((await provider.tokens())?.refresh_token).toBe('fixture')
  provider.markStepUpPending('read')
  expect((await provider.tokens())?.refresh_token).toBeUndefined()
})

test('the catalog of supported OAuth scopes is not a default grant', () => {
  const provider = new McpAuthProvider('scopes', { type: 'http', url: 'http://localhost' })
  const metadata = {
    issuer: 'https://example.invalid', authorization_endpoint: 'https://example.invalid/auth',
    token_endpoint: 'https://example.invalid/token', response_types_supported: ['code'],
    scopes_supported: ['read', 'write'],
  }
  provider.setMetadata(metadata)
  expect(provider.clientMetadata.scope).toBeUndefined()
  provider.setMetadata({ ...metadata, default_scope: 'read' })
  expect(provider.clientMetadata.scope).toBe('read')
})

test('an MCP token without a lifetime still works after an hour', async () => {
  let value = {}
  using storage = spyOn(secureStorage, 'getSecureStorage').mockReturnValue({
    read: () => value,
    readAsync: async () => value,
    update: data => { value = data; return { success: true } },
  } as ReturnType<typeof secureStorage.getSecureStorage>)
  const now = Date.now()
  using clock = spyOn(Date, 'now').mockReturnValue(now)
  const provider = new McpAuthProvider('no-expiry', { type: 'http', url: 'http://localhost' })
  await provider.saveTokens({ access_token: 'fixture', token_type: 'Bearer' })
  clock.mockReturnValue(now + 3_601_000)
  expect((await provider.tokens())?.access_token).toBe('fixture')
})

test('clearing MCP credentials during refresh discards the late response', async () => {
  const lockfile = await import('../../utils/lockfile.js')
  using lock = spyOn(lockfile, 'lock').mockResolvedValue(async () => {})
  let value = {}
  using storage = spyOn(secureStorage, 'getSecureStorage').mockReturnValue({
    read: () => value,
    readAsync: async () => value,
    update: data => { value = data; return { success: true } },
  } as ReturnType<typeof secureStorage.getSecureStorage>)
  const provider = new McpAuthProvider('clear', {
    type: 'http', url: 'https://example.invalid', oauth: { clientId: 'fixture' },
  })
  provider.setMetadata({
    issuer: 'https://example.invalid', authorization_endpoint: 'https://example.invalid/auth',
    token_endpoint: 'https://example.invalid/token', response_types_supported: ['code'],
  })
  await provider.saveTokens({
    access_token: 'old', refresh_token: 'fixture', token_type: 'Bearer', expires_in: 0,
  })
  using request = spyOn(globalThis, 'fetch').mockImplementation(async () => {
    value = {}
    return Response.json({ access_token: 'late', refresh_token: 'new', token_type: 'Bearer' })
  })
  const result = await provider.refreshAuthorization('fixture')
  expect(request).toHaveBeenCalled()
  expect(result).toBeUndefined()
  expect(value).toEqual({})
})

test('OAuth POST requests do not forward tokens through redirects', async () => {
  const lockfile = await import('../../utils/lockfile.js')
  using lock = spyOn(lockfile, 'lock').mockResolvedValue(async () => {})
  let value = {}
  using storage = spyOn(secureStorage, 'getSecureStorage').mockReturnValue({
    read: () => value, readAsync: async () => value,
    update: data => { value = data; return { success: true } },
  } as ReturnType<typeof secureStorage.getSecureStorage>)
  const provider = new McpAuthProvider('redirect', {
    type: 'http', url: 'https://example.invalid', oauth: { clientId: 'fixture' },
  })
  provider.setMetadata({
    issuer: 'https://example.invalid', authorization_endpoint: 'https://example.invalid/auth',
    token_endpoint: 'https://example.invalid/token', response_types_supported: ['code'],
  })
  await provider.saveTokens({
    access_token: 'old', refresh_token: 'fixture', token_type: 'Bearer', expires_in: 0,
  })
  using request = spyOn(globalThis, 'fetch').mockResolvedValue(
    Response.json({ access_token: 'next', token_type: 'Bearer' }),
  )
  await provider.refreshAuthorization('fixture')
  expect(request.mock.calls[0]?.[1]?.redirect).toBe('error')
})

test('interactive MCP re-authentication leaves the working grant available until success', async () => {
  let value = {}
  using storage = spyOn(secureStorage, 'getSecureStorage').mockReturnValue({
    read: () => value, readAsync: async () => value,
    update: data => { value = data; return { success: true } },
  } as ReturnType<typeof secureStorage.getSecureStorage>)
  const config = { type: 'http' as const, url: 'https://example.invalid' }
  const current = new McpAuthProvider('active', config)
  const login = new McpAuthProvider('active', config, 'http://127.0.0.1/callback', true)
  await current.saveClientInformation({ client_id: 'existing' })
  await current.saveTokens({ access_token: 'old', token_type: 'Bearer', expires_in: 3600 })
  expect(await login.tokens()).toBeUndefined()
  await login.invalidateCredentials('tokens')
  await login.invalidateCredentials('client')
  await login.saveClientInformation({ client_id: 'replacement' })
  expect((await current.clientInformation())?.client_id).toBe('existing')
  expect((await login.clientInformation())?.client_id).toBe('replacement')
  expect((await current.tokens())?.access_token).toBe('old')
  await login.saveTokens({ access_token: 'new', token_type: 'Bearer', expires_in: 3600 })
  expect((await current.tokens())?.access_token).toBe('new')
  expect((await login.tokens())?.access_token).toBe('new')
  expect((await current.clientInformation())?.client_id).toBe('replacement')
})
