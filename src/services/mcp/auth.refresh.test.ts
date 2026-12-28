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
