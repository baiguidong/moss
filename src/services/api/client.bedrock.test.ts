import { afterEach, beforeEach, describe, expect, mock, spyOn, test } from 'bun:test'

let capturedOptions: Record<string, unknown> | undefined
const testGlobal = globalThis as typeof globalThis & {
  MACRO?: { VERSION: string }
}
const originalMacro = testGlobal.MACRO

class MockAnthropicBedrock {
  constructor(options: Record<string, unknown>) {
    capturedOptions = options
  }
}

mock.module('@anthropic-ai/bedrock-sdk', () => ({
  AnthropicBedrock: MockAnthropicBedrock,
}))

const { getAnthropicClient } = await import('./client.js')
const auth = await import('../../utils/auth.js')

const environmentKeys = [
  'CLAUDE_CODE_USE_BEDROCK',
  'CLAUDE_CODE_SKIP_BEDROCK_AUTH',
  'AWS_BEARER_TOKEN_BEDROCK',
  'ANTHROPIC_BEDROCK_BASE_URL',
  'MOSS_MODEL_AUTH_TOKEN',
  'ANTHROPIC_CUSTOM_HEADERS',
] as const

const originalEnvironment = new Map(
  environmentKeys.map(key => [key, process.env[key]]),
)

beforeEach(() => {
  capturedOptions = undefined
  testGlobal.MACRO = { VERSION: 'test' }
  for (const key of environmentKeys) delete process.env[key]
  process.env.CLAUDE_CODE_USE_BEDROCK = '1'
})

afterEach(() => {
  for (const key of environmentKeys) {
    const value = originalEnvironment.get(key)
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
  if (originalMacro === undefined) delete testGlobal.MACRO
  else testGlobal.MACRO = originalMacro
})

describe('Bedrock authentication options', () => {
  test('passes bearer tokens as the SDK apiKey without skipAuth', async () => {
    process.env.AWS_BEARER_TOKEN_BEDROCK = 'bedrock-token'
    process.env.CLAUDE_CODE_SKIP_BEDROCK_AUTH = '1'

    await getAnthropicClient({ maxRetries: 0, model: 'sonnet' })

    expect(capturedOptions).toMatchObject({
      apiKey: 'bedrock-token',
      defaultHeaders: { Authorization: 'Bearer bedrock-token' },
    })
    expect(capturedOptions?.skipAuth).toBeUndefined()
  })

  test('uses skipAuth when no bearer token is configured', async () => {
    process.env.CLAUDE_CODE_SKIP_BEDROCK_AUTH = 'true'

    await getAnthropicClient({ maxRetries: 0, model: 'sonnet' })

    expect(capturedOptions).toMatchObject({ skipAuth: true })
    expect(capturedOptions?.apiKey).toBeUndefined()
  })

  test('treats empty GitHub Actions Bedrock inputs as unset', async () => {
    process.env.AWS_BEARER_TOKEN_BEDROCK = ''
    process.env.ANTHROPIC_BEDROCK_BASE_URL = ''

    await getAnthropicClient({ maxRetries: 0, model: 'sonnet' })

    expect(capturedOptions?.apiKey).toBeUndefined()
    expect(capturedOptions?.baseURL).toBeUndefined()
  })

  test('lets SigV4 own Authorization when helper or custom headers provide one', async () => {
    process.env.ANTHROPIC_CUSTOM_HEADERS = 'Authorization: Bearer stale\nX-Proxy: enabled'
    const refresh = spyOn(auth, 'refreshAndGetAwsCredentials').mockResolvedValue({
      accessKeyId: 'access',
      secretAccessKey: 'secret',
      sessionToken: 'session',
    })
    try {
      await getAnthropicClient({ maxRetries: 0, model: 'sonnet' })
      expect(capturedOptions?.defaultHeaders).not.toHaveProperty('Authorization')
      expect(capturedOptions?.defaultHeaders).toMatchObject({ 'X-Proxy': 'enabled' })
      expect(capturedOptions).toMatchObject({
        awsAccessKey: 'access',
        awsSecretKey: 'secret',
        awsSessionToken: 'session',
      })
    } finally {
      refresh.mockRestore()
    }
  })
})
