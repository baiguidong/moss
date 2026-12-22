import { expect, test } from 'bun:test'
import { WebFetchTool } from './WebFetchTool.js'

async function check(
  host: string,
  { deny = '', ask = '', allow = '' } = {},
) {
  const rules = (domain: string) =>
    domain ? { userSettings: ['WebFetch(domain:' + domain + ')'] } : {}
  const toolPermissionContext = {
    alwaysDenyRules: rules(deny),
    alwaysAskRules: rules(ask),
    alwaysAllowRules: rules(allow),
  }
  return WebFetchTool.checkPermissions(
    { url: 'https://' + host + '/3/', prompt: 'fixture' },
    { getAppState: () => ({ toolPermissionContext }) } as Parameters<typeof WebFetchTool.checkPermissions>[1],
  )
}

test('WebFetch checks explicit rules before preapproved hosts', async () => {
  const host = 'docs.python.org'
  expect((await check(host, { deny: host, ask: host, allow: host })).behavior).toBe('deny')
  expect((await check(host, { ask: host, allow: host })).behavior).toBe('ask')
  expect((await check(host, { allow: host })).decisionReason?.type).toBe('rule')
  expect((await check(host)).behavior).toBe('allow')
  expect((await check('fixture.invalid')).behavior).toBe('ask')
})

test('WebFetch global domain rules preserve deny, ask, allow precedence', async () => {
  for (const host of ['fixture.invalid', 'docs.python.org']) {
    expect((await check(host, { deny: '*', allow: host })).behavior).toBe('deny')
    expect((await check(host, { ask: '*', allow: host })).behavior).toBe('ask')
    expect((await check(host, { allow: '*' })).behavior).toBe('allow')
    expect((await check(host, { deny: host, allow: '*' })).behavior).toBe('deny')
    expect((await check(host, { ask: host, allow: '*' })).behavior).toBe('ask')
  }
})

test('WebFetch wildcard rules match only subdomains and respect rule priority', async () => {
  const wildcard = '*.Fixture.Invalid'
  for (const host of ['one.fixture.invalid', 'one.two.fixture.invalid']) {
    expect((await check(host, { allow: wildcard })).behavior).toBe('allow')
    expect((await check(host, { deny: wildcard, allow: host })).behavior).toBe('deny')
    expect((await check(host, { ask: wildcard, allow: host })).behavior).toBe('ask')
  }
  for (const host of ['fixture.invalid', 'otherfixture.invalid', 'fixture.invalid.example']) {
    expect((await check(host, { allow: wildcard })).behavior).toBe('ask')
  }
  expect((await check('docs.python.org', { deny: '*.python.org' })).behavior).toBe('deny')
  expect((await check('one.fixture.invalid.', { deny: wildcard })).behavior).toBe('deny')
  expect((await check('one.fixture.invalid', { deny: 'One.Fixture.Invalid' })).behavior).toBe('deny')
})
