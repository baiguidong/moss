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
