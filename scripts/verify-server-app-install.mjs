// Runs against a real deployment. Uses a unique test employee and restricts the test app to that employee.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { createServerAppClient, serverAppName } from '../ui/src/apps/server-app-client.mjs'

const base = new URL(process.env.MOSS_ACCEPT_URL).origin
const sshHost = process.env.MOSS_ACCEPT_SSH
assert.ok(sshHost && !sshHost.startsWith('-'))
const ssh = cmd => execFileSync('ssh', ['-o', 'BatchMode=yes', sshHost, cmd], { encoding: 'utf8' }).trim()
const apiRoot = '/api/v1/admin/server-apps'
const run = randomUUID()
const name = 'market-check-' + run.slice(0, 8)
const key = randomUUID()
const password = randomUUID()
async function api(token, path, body, method = body ? 'POST' : 'GET', status = 200) {
  const response = await fetch(base + path, { method, redirect: 'error',
    headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) },
    body: body && JSON.stringify(body), signal: AbortSignal.timeout(150000) })
  assert.equal(response.status, status, method + ' ' + path + ' HTTP ' + response.status)
  return response.json()
}
const login = async (username, password) => (await api(null, '/api/v1/auth/login', { username, password })).access_token
const admin = await login(process.env.MOSS_ACCEPT_ADMIN || 'admin', (await readFile('/dev/stdin', 'utf8')).trimEnd())
assert.ok(admin)
const market = await api(admin, apiRoot + '/market')
assert.equal(market.offline, false)
for (const version of ['1.0.0', '1.1.0'])
  assert.ok(market.apps.some(release => release.id === 'moss.clock' && release.version === version && release.artifact.runtime === 'node'))
const initial = (await api(admin, apiRoot)).apps
const spec = { id: 'moss.clock', version: '1.0.0', instanceName: name }
const { user } = await api(admin, '/api/v1/users', { name, password, role: 'user' })
let id, connection
const installed = async () => (await api(admin, apiRoot)).apps.find(row => row.instanceId === id)
const action = async (verb, data = {}) => api(admin, apiRoot + '/' + id + '/' + verb, { expectedRevision: (await installed()).revision, ...data })
const inspect = () => JSON.parse(ssh('docker inspect moss-app-' + id))[0]
const inspectWorkload = state => {
  assert.equal(state.State.Health.Status, 'healthy')
  assert.equal(state.Config.User, '1000:1000')
  assert.equal(state.HostConfig.ReadonlyRootfs, true)
  assert.equal(state.Mounts.find(m => m.Destination === '/app').RW, false)
  assert.equal(state.Mounts.find(m => m.Destination === '/data').RW, true)
  assert.equal(state.Image, ssh("docker image inspect --format '{{.Id}}' node:22-bookworm-slim@sha256:be979e5523c76fa4d5ca4ebd3099078f220aa47ec39c48ad5b5df9314debd6eb"))
}
try {
  const employee = await login(name, password)
  await api(employee, apiRoot + '/install', spec, 'POST', 403)
  assert.equal(initial.some(app => app.instanceName === name), false)
  try {
    id = (await api(admin, apiRoot + '/install', spec)).instanceId
  } catch (error) {
    id = (await api(admin, apiRoot)).apps.find(app => app.instanceName === name)?.instanceId
    throw error
  }
  assert.match(id, /^[0-9a-f-]{36}$/)
  const v1 = inspect()
  inspectWorkload(v1)
  ssh('docker exec moss-app-' + id + ' touch /data/' + run)
  for (const verb of ['stage', 'uninstall'])
    await api(employee, apiRoot + '/' + id + '/' + verb, {}, 'POST', 403)
  await action('audience', { audience: { mode: 'selected', users: [user.id], departments: [], roles: [] } })
  await action('configure', { key })
  await action('publish')
  const desktop = createServerAppClient({ resolveConnection: async () => ({ serverUrl: base, authToken: employee, loginId: run }) })
  async function connect() {
    const app = (await desktop.list()).find(row => row.displayName.endsWith(name))
    assert.ok(app)
    const session = { id: run, appIds: [app.id] }
    const runtime = await desktop.prepare(session, session.appIds)
    const server = serverAppName(app.id)
    const client = new Client({ name: 'moss-install-acceptance', version: '1' })
    await client.connect(new StreamableHTTPClientTransport(new URL(runtime.servers[server].url), { fetch: runtime.transports.get(server) }))
    assert.deepEqual((await client.listTools()).tools.map(tool => tool.name), ['current_time'])
    return client
  }
  const call = client => client.callTool({ name: 'current_time', arguments: { timezone: 'Asia/Shanghai' } })
  connection = await connect()
  assert.match((await call(connection)).content[0].text, /Asia\/Shanghai/)
  assert.ok(!JSON.stringify(await api(employee, '/api/v1/server-apps')).includes(key))
  if (process.env.MOSS_ACCEPT_DESKTOP === '1') {
    const appHome = await mkdtemp(path.join(os.tmpdir(), 'moss-clock-desktop-'))
    const ui = fileURLToPath(new URL('../ui/', import.meta.url))
    try {
      const env = { ...process.env, MOSS_HOME:appHome, MOSS_CONFIG_DIR:appHome,
        MOSS_CLOCK_EMPLOYEE_PASSWORD:password, MOSS_CLOCK_EMPLOYEE_NAME:name,
        MOSS_CLOCK_DISPLAY:(await installed()).displayName }
      delete env.ELECTRON_RUN_AS_NODE
      execFileSync(path.join(ui,'node_modules/.bin/electron'), ['tests/helpers/server-app-clock-main.mjs'],
        {cwd:ui,env,stdio:['ignore','inherit','inherit'],timeout:180000})
    } finally { await rm(appHome,{recursive:true,force:true,maxRetries:5,retryDelay:200}) }
  }
  await action('tool-audience', { tool: 'current_time', audience: { mode: 'selected', users: [], roles: [], departments: [] } })
  const denied = await call(connection)
  assert.equal(denied.isError, true)
  assert.match(denied.content[0].text, /申请/)
  await action('tool-audience', { tool: 'current_time', audience: { mode: 'all' } })
  await action('stage', { version: '1.1.0' })
  assert.equal(v1.Id, inspect().Id)
  await action('publish')
  const v2 = inspect()
  inspectWorkload(v2)
  assert.notEqual(v2.Id, v1.Id)
  ssh('test -z "$(docker ps -aq --no-trunc --filter id=' + v1.Id + ')"')
  ssh('docker exec moss-app-' + id + ' test -f /data/' + run)
  const data = v2.Mounts.find(m => m.Destination === '/data').Source
  assert.match(data, /^\/[\w/-]+\/data\/[a-f0-9-]{36}$/)
  const backup = data.replace('/data/' + id, '/backups/' + id)
  ssh('test -n "$(find ' + backup + ' -name ' + run + ' -print -quit)"')
  await connection.close()
  connection = await connect()
  assert.match((await call(connection)).content[0].text, /UTC \d{4}/)
  await action('rollback')
  await action('publish')
  assert.equal((await installed()).version, '1.0.0')
  ssh('docker exec moss-app-' + id + ' test -f /data/' + run)
  await connection.close()
  connection = await connect()
  assert.doesNotMatch((await call(connection)).content[0].text, /UTC \d{4}/)
  const { events } = await api(admin, apiRoot + '/audit')
  assert.ok(events.some(e => e.instance_id === id && e.user_id === user.id && e.outcome === 'denied'))
  assert.ok(events.some(e => e.instance_id === id && e.user_id === user.id && e.outcome === 'ok'))
  await action('uninstall')
  assert.equal(await installed(), undefined)
  assert.equal((await desktop.list()).some(a => a.displayName.endsWith(name)), false)
  ssh('test -z "$(docker ps -aq --filter label=com.moss.installation=' + id + ')" && test -z "$(docker network ls -q --filter label=com.moss.installation=' + id + ')" && test -f ' + data + '/' + run)
  console.log('PASS', JSON.stringify({ instanceId: id, initialApps: initial.length, oldContainer: v1.Id.slice(0,12), upgradedContainer: v2.Id.slice(0,12), versionRollback: true, dataRetained: true, deniedToolAudited: true }))
} finally {
  try {
    await connection?.close()
    if (id && await installed()) await action('uninstall')
  } finally { await api(admin, '/api/v1/users/' + user.id, undefined, 'DELETE') }
}
