import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'

const base = process.env.MOSS_DEMO_URL || 'http://127.0.0.1:43241'
const accounts = JSON.parse(await readFile(process.argv[2], 'utf8'))
async function api(path, token, method = 'GET', body, status = 200) {
  const res = await fetch(base + '/api/v1/' + path, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) },
    body: body && JSON.stringify(body),
  })
  const data = await res.json()
  assert.equal(res.status, status, path + ' ' + String(data.error || ''))
  return data
}
const login = async (username, password) =>
  (await api('auth/login', null, 'POST', { username, password })).access_token
const admin = await login('demo-admin', accounts.admin)
const manage = 'admin/server-apps'
const users = (await api('users', admin)).users
for (const letter of ['a', 'b']) {
  const name = 'demo-member-' + letter
  if (!users.some((user) => user.name === name))
    await api('users', admin, 'POST', { name, password: accounts[letter], role: 'user' })
}
const a = await login('demo-member-a', accounts.a)
const b = await login('demo-member-b', accounts.b)
const [release, update] = (await api(manage + '/market', admin)).apps.filter(r => r.id === 'moss.finance-demo')
assert.equal(release.executionTarget, 'server')
const old = (await api(manage, admin)).apps.find((app) => app.id === release.id)
if (old) await api(manage + '/' + old.instanceId + '/uninstall', admin, 'POST', {})
const { instanceId } = await api(manage + '/install', admin, 'POST', release)
assert.equal((await api(manage + '/install', admin, 'POST', release)).instanceId, instanceId)
const action = (verb, body = {}) => api(manage + '/' + instanceId + '/' + verb, admin, 'POST', body)
assert.equal((await api('server-apps', a)).apps.some(app => app.instanceId === instanceId), false)
await api(manage, a, 'GET', undefined, 403)
await api(manage + '/' + instanceId + '/publish', admin, 'POST', {}, 409)
await action('configure', { key: accounts.enterpriseKey })
await action('publish')
const catalog = await api('server-apps', a)
assert.equal(catalog.apps.some(app => app.instanceId === instanceId), true)
assert.ok(!JSON.stringify(catalog).includes(accounts.enterpriseKey))
console.log('PASS signed market, idempotent install, draft, enterprise Key, publication and employee catalog')
async function connect(token, sessionId, generation = 1) {
  const binding = await api('server-app-bindings', token, 'POST', { instanceId, sessionId, generation })
  const client = new Client({ name: 'moss-demo-acceptance', version: '1.0.0' })
  await client.connect(
    new StreamableHTTPClientTransport(new URL(base + binding.path), {
      requestInit: { headers: { Authorization: 'Bearer ' + binding.token } },
    }),
  )
  return { client, binding }
}
const first = await connect(a, 'acceptance-a'),
  second = await connect(b, 'acceptance-b')
try {
  assert.deepEqual(
    (await first.client.listTools()).tools.map((tool) => tool.name),
    [release.tools[0]],
  )
  assert.equal((await first.client.listPrompts()).prompts[0].name, release.prompts[0])
  assert.match((await first.client.getPrompt({ name: release.prompts[0] })).messages[0].content.text, /报销/)
  assert.equal((await first.client.listResources()).resources[0].uri, release.skills[0].uri)
  assert.match(
    (await first.client.readResource({ uri: release.skills[0].uri })).contents[0].text,
    /expense_status/,
  )
  const call = async (client) => {
    const result = await client.callTool({ name: release.tools[0], arguments: {} })
    assert.ok(!result.isError, 'expense tool returned an error')
    return result.structuredContent || JSON.parse(result.content[0].text)
  }
  const one = await call(first.client),
    two = await call(second.client)
  assert.notEqual(one.expenseId, two.expenseId)
  assert.equal(one.synthetic, true)
  const denied = await first.client.callTool({ name: 'unpublished', arguments: {} }).then(
    () => false,
    () => true,
  )
  assert.equal(denied, true)
  console.log(
    'PASS standard MCP tools, prompts, Skill resource, employee-specific expense and unpublished-tool denial',
  )
  await action('disable')
  await assert.rejects(() => first.client.listTools())
  assert.equal((await api('server-apps', b)).apps.some(app => app.instanceId === instanceId), false)
  await action('publish')
  await assert.rejects(() => first.client.listTools())
  const { events } = await api(manage + '/audit', admin)
  assert.equal(
    new Set(
      events
        .filter((e) => e.operation === 'tools/call/' + release.tools[0] && e.outcome === 'ok')
        .map((e) => e.user_id),
    ).size,
    2,
  )
  assert.ok(events.some((e) => e.outcome === 'denied'))
  assert.ok(!JSON.stringify(events).includes(accounts.enterpriseKey))
  console.log(
    'PASS disable/republication revokes old bindings, two employee audit records, no enterprise key in response',
  )
  const installed = async () => (await api(manage, admin)).apps.find((app) => app.instanceId === instanceId)
  const original = await installed()
  const v1 = await connect(a, 'version-one')
  const request = { version: update.version, expectedRevision: original.revision }
  const competing = await Promise.all(
    [0, 1].map(() =>
      fetch(base + '/api/v1/' + manage + '/' + instanceId + '/stage', {
        method: 'POST',
        headers: { authorization: 'Bearer ' + admin, 'content-type': 'application/json' },
        body: JSON.stringify(request),
      }),
    ),
  )
  assert.deepEqual(competing.map((r) => r.status).sort(), [200, 409])
  const staged = await installed()
  assert.equal(staged.pending.version, update.version)
  assert.equal((await api('server-apps', a)).apps.find(app => app.instanceId === instanceId).version, release.version)
  assert.deepEqual(
    (await v1.client.listTools()).tools.map((t) => t.name),
    release.tools,
  )
  await api(manage + '/' + instanceId + '/publish', admin, 'POST', {}, 409)
  await action('publish', { expectedRevision: staged.revision })
  await assert.rejects(() => v1.client.listTools())
  await api(
    'server-app-bindings',
    a,
    'POST',
    { instanceId, sessionId: 'stale', generation: original.generation },
    409,
  )
  const upgraded = await installed()
  assert.equal(upgraded.configured, true)
  const v2 = await connect(a, 'version-two', upgraded.generation)
  assert.equal(v2.client.getServerVersion().version, update.version)
  assert.deepEqual((await v2.client.listTools()).tools.map((t) => t.name).sort(), [...update.tools].sort())
  assert.equal((await call(v2.client)).expenseId, one.expenseId)
  assert.match((await v2.client.callTool({ name: 'expense_policy', arguments: {} })).content[0].text, /需附发票/)
  assert.match((await v2.client.readResource({ uri: update.skills[1].uri })).contents[0].text, /expense_policy/)
  await action('rollback', { expectedRevision: upgraded.revision })
  await action('publish', { expectedRevision: (await installed()).revision })
  const restored = await installed()
  assert.equal(restored.version, release.version)
  await assert.rejects(() => v1.client.listTools())
  await assert.rejects(() => v2.client.listTools())
  const fresh = await connect(a, 'after-rollback', restored.generation)
  assert.equal(fresh.client.getServerVersion().version, release.version)
  assert.deepEqual(
    (await fresh.client.listTools()).tools.map((t) => t.name),
    release.tools,
  )
  assert.equal((await call(fresh.client)).expenseId, one.expenseId)
  await assert.rejects(() => fresh.client.callTool({ name: 'expense_policy', arguments: {} }))
  const history = (await api(manage + '/audit', admin)).events.filter((e) => e.instance_id === instanceId)
  for (const op of ['stage/2.0.0', 'publish/1.0.0/2.0.0', 'rollback/1.0.0', 'publish/2.0.0/1.0.0'])
    assert.ok(history.some((e) => e.operation === op && e.outcome === 'ok'))
  await Promise.all([v1.client.close(), v2.client.close(), fresh.client.close()])
  console.log(
    'PASS concurrent stage, explicit publish, old binding and stale selection rejection, v2 tool and Skill, private v1/v2 rollback, unchanged employee and key, lifecycle audit',
  )
} finally {
  await Promise.all([first.client.close(), second.client.close()])
}
