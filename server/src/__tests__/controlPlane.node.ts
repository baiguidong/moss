import serverPackage from '../../package.json' with { type: 'json' }
import { updateSystemSettings } from '../systemSettings.js'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createModels } from '../model/index.js'
import { createAuthService } from '../auth/service.js'
import { readServerConfig } from '../config.js'
import { startServer } from '../server.js'

const root = await mkdtemp(join(tmpdir(), 'moss-control-plane-'))
process.env.MOSS_SERVER_HOME = root
const models = await createModels({ driver: 'sqlite', filename: join(root, 'db.sqlite') })
const { service: auth } = await createAuthService({ db: models.db, tokenTtlSec: 3600,
  bootstrapAdmin: { username: 'admin', password: 'fixture-password', email: 'admin@example.test' } })
const admin = await auth.issueTokenFromPassword({ username: 'admin', password: 'fixture-password' })
const principal = (await auth.verifyAccessToken(admin.access_token))!
const created = await auth.createUser({ orgId: principal.orgId, name: 'Alice', email: 'alice@example.test', role: 'user', password: 'alice-password' }, principal)
const alice = await auth.issueTokenFromPassword({ email: 'alice@example.test', password: 'alice-password' })
const { config } = await readServerConfig(join(root, 'server.json'))
const newApiService = {
  enabled: () => true,
  ensureUserKey: async () => ({
    url: 'https://models.example.test/router',
    apiKey: 'fixture-secret',
    model: 'enterprise-test',
    availableModels: ['enterprise-test', 'enterprise-fast'],
    fastModel: 'enterprise-fast',
    expiresAt: 0,
  }),
  userInfoById: async () => null,
}
const app = startServer({ ...config, port: 0, host: '127.0.0.1' }, models, auth, undefined, undefined, undefined, undefined, newApiService as any)
try {
  const base = `http://127.0.0.1:${await app.ready}`
  const call = async (route: string, token = admin.access_token, body?: unknown, method = body ? 'POST' : 'GET') => {
    const response = await fetch(base + route, { method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })
    return { status: response.status, body: await response.json() as any }
  }
  const health = (await call('/healthz')).body
  assert.equal(health.role, 'control-plane')
  assert.equal(health.version, serverPackage.version)
  for (const [route, method] of [['/api/v1/sessions', 'GET'], ['/api/v1/sessions', 'POST'], ['/api/v1/sessions/old/resume', 'POST'], ['/api/v1/cron/tasks', 'GET']]) {
    const result = await call(route!, admin.access_token, undefined, method)
    assert.equal(result.status, 410); assert.equal(result.body.code, 'SERVER_EXECUTION_RETIRED')
  }
  const heartbeat = { id: 'desktop-alice', epoch: 'epoch-a', name: 'Alice laptop', kind: 'desktop', version: 'test', platform: 'linux', status: { activeSessions: 0 } }
  const enrollment = await call('/api/v1/hosts/enroll', alice.access_token, heartbeat)
  assert.equal(enrollment.status, 200)
  const deviceToken = enrollment.body.token
  assert.match(deviceToken, /^moss_host_/)
  assert.equal((await call('/api/v1/users', deviceToken)).status, 401)
  assert.equal((await call('/api/v1/hosts/heartbeat', deviceToken, { ...heartbeat, id: 'other-device' })).status, 403)
  assert.equal((await call('/api/v1/hosts/enroll', admin.access_token, heartbeat)).status, 403)
  assert.equal((await call('/api/v1/hosts', alice.access_token)).body.hosts.length, 1)
  assert.equal((await call('/api/v1/hosts?all=true', alice.access_token)).status, 403)
  // Identical display names do not prove that two registrations are one device.
  const historical = { ...heartbeat, id: 'desktop-alice-old' }
  const oldEnrollment = await call('/api/v1/hosts/enroll', alice.access_token, historical)
  await call('/api/v1/hosts/desktop-alice-old/schedules/old-daily', alice.access_token,
    { config: { name: 'Daily', cron: '0 9 * * *', prompt: 'Summarize', enabled: false }, revision: 0 }, 'PUT')
  await call('/api/v1/hosts/desktop-alice-old/mailbox', alice.access_token, { assigned: true }, 'PUT')
  assert.equal((await call('/api/v1/hosts', alice.access_token)).body.hosts.length, 2)
  assert.equal((await call('/api/v1/hosts/desktop-alice-old', alice.access_token, undefined, 'DELETE')).status, 409)
  const makeOffline = async () => {
    await models.db.prepare('UPDATE hosts SET last_seen=? WHERE id=?').run(Date.now() - 100_000, historical.id)
  }
  await makeOffline()
  assert.equal((await call('/api/v1/hosts/desktop-alice-old', admin.access_token, undefined, 'DELETE')).status, 200)
  assert.equal((await call('/api/v1/hosts', alice.access_token)).body.hosts.length, 1)
  assert.equal((await call('/api/v1/hosts?all=true')).body.hosts.length, 1)
  const restored = await call('/api/v1/hosts/heartbeat', oldEnrollment.body.token, historical)
  assert.equal(restored.status, 200)
  assert.equal(restored.body.mailbox, true)
  assert.equal(restored.body.schedules[0].id, 'old-daily')
  assert.equal((await call('/api/v1/hosts', alice.access_token)).body.hosts.length, 2)
  await call('/api/v1/hosts/desktop-alice-old/access', admin.access_token, { revoked: true }, 'PUT')
  await makeOffline()
  assert.equal((await call('/api/v1/hosts/desktop-alice-old', alice.access_token, undefined, 'DELETE')).status, 200)
  assert.equal((await call('/api/v1/hosts/enroll', alice.access_token, historical)).status, 403)
  assert.equal((await call('/api/v1/hosts/heartbeat', oldEnrollment.body.token, historical)).body.access.allowed, false)
  await makeOffline()
  await call('/api/v1/hosts/desktop-alice-old', alice.access_token, undefined, 'DELETE')
  const adminHost = { ...heartbeat, id: 'desktop-admin' }
  await call('/api/v1/hosts/enroll', admin.access_token, adminHost)
  assert.equal((await call('/api/v1/hosts/desktop-admin', alice.access_token, undefined, 'DELETE')).status, 404)
  const memberInventory = (await call('/api/v1/hosts/inventory', alice.access_token)).body
  assert.deepEqual(memberInventory.hosts.map((host: any) => host.id), ['desktop-alice'])
  assert.equal(memberInventory.manageWorkers, false)
  const adminInventory = (await call('/api/v1/hosts/inventory')).body
  assert.equal(adminInventory.hosts.find((host: any) => host.id === 'desktop-alice').owner, 'Alice')
  assert.ok(adminInventory.hosts.some((host: any) => host.id === 'desktop-admin'))
  assert.equal(adminInventory.manageWorkers, true)
  const command = { id: 'command-one', action: 'pause' }
  assert.equal((await call('/api/v1/hosts/desktop-alice/commands', admin.access_token, command)).status, 202)
  assert.equal((await call('/api/v1/hosts/desktop-alice/commands', admin.access_token, command)).status, 202)
  assert.equal((await call('/api/v1/hosts/desktop-alice/commands', admin.access_token, { ...command, action: 'resume' })).status, 409)
  let report = await call('/api/v1/hosts/heartbeat', deviceToken, heartbeat)
  assert.equal(report.body.commands.length, 1)
  assert.equal((await call('/api/v1/hosts/heartbeat', deviceToken, heartbeat)).body.commands.length, 0)
  assert.equal((await call('/api/v1/hosts/desktop-alice/commands/command-one', deviceToken, { epoch: 'epoch-a', state: 'succeeded' })).body.ok, true)
  assert.equal((await call('/api/v1/hosts/desktop-alice/commands', admin.access_token)).body.commands[0].state, 'succeeded')
  await call('/api/v1/hosts/desktop-alice/commands', admin.access_token, { id: 'command-two', action: 'pause' })
  await call('/api/v1/hosts/heartbeat', deviceToken, heartbeat)
  await call('/api/v1/hosts/heartbeat', deviceToken, { ...heartbeat, epoch: 'epoch-b' })
  assert.equal((await call('/api/v1/hosts/desktop-alice/commands', admin.access_token)).body.commands.find((c: any) => c.id === 'command-two').state, 'failed')
  assert.equal((await call('/api/v1/host-policy', alice.access_token, { settings: {} }, 'PUT')).status, 403)
  assert.equal((await call('/api/v1/host-policy', admin.access_token, { settings: { shell: 'rm' } }, 'PUT')).status, 400)
  assert.equal((await call('/api/v1/host-policy', admin.access_token, { settings: { bypassPermissions: false } }, 'PUT')).status, 200)
  report = await call('/api/v1/hosts/heartbeat', deviceToken, { ...heartbeat, epoch: 'epoch-b' })
  assert.deepEqual(report.body.policy, { revision: 1, settings: { bypassPermissions: false } })
  const event = { eventId: 'usage-one', sessionId: 'session-one', model: 'test', occurredAt: Date.now(), inputTokens: 10, outputTokens: 5, cacheReadTokens: 0, cacheWriteTokens: 0 }
  for (let i = 0; i < 2; i++) assert.equal((await call('/api/v1/hosts/desktop-alice/usage', deviceToken, { events: [event] })).status, 200)
  assert.equal((await call('/api/v1/usage', alice.access_token)).body.totals.totalTokens, 15)
  assert.equal((await call('/api/v1/hosts/desktop-alice/usage', deviceToken, { events: [{ ...event, inputTokens: -1 }] })).status, 400)
  updateSystemSettings({ models: { text: {
    model: 'enterprise-test', baseUrl: 'https://models.example.test', apiKey: 'fixture-secret',
    declaredContextByModel: { 'enterprise-test': 800_000, 'enterprise-fast': 500_000 },
  } } })
  await call('/api/v1/host-policy', admin.access_token, { settings: { useEnterpriseModel: true } }, 'PUT')
  report = await call('/api/v1/hosts/heartbeat', deviceToken, heartbeat)
  assert.equal(report.body.modelConfig.apiKey, 'fixture-secret')
  assert.equal(report.body.modelConfig.url, 'https://models.example.test/router')
  assert.equal(report.body.modelConfig.model, 'enterprise-test')
  assert.equal(JSON.stringify((await call('/api/v1/hosts', alice.access_token)).body).includes('fixture-secret'), false)
  assert.equal(JSON.stringify((await call('/api/v1/host-policy', alice.access_token)).body).includes('fixture-secret'), false)
  await call('/api/v1/host-policy', admin.access_token, { settings: {} }, 'PUT')
  const config = { name: 'Daily', cron: '0 9 * * *', prompt: 'Summarize', enabled: false }
  assert.equal((await call('/api/v1/hosts/desktop-alice/schedules/daily', alice.access_token, { config, revision: 0 }, 'PUT')).status, 200)
  assert.equal((await call('/api/v1/hosts/desktop-alice/schedules/daily', alice.access_token, { config, revision: 0 }, 'PUT')).status, 409)
  report = await call('/api/v1/hosts/heartbeat', deviceToken, heartbeat)
  assert.equal(report.body.schedules[0].appliedRevision, 0)
  await call('/api/v1/hosts/heartbeat', deviceToken, { ...heartbeat, schedules: [{ id: 'daily', revision: 1 }] })
  assert.equal((await call('/api/v1/hosts/desktop-alice/schedules', alice.access_token)).body.schedules[0].appliedRevision, 1)
  await call('/api/v1/hosts/desktop-alice/schedules/daily', alice.access_token, { deleted: true, revision: 1 }, 'PUT')
  report = await call('/api/v1/hosts/heartbeat', deviceToken, heartbeat)
  assert.equal(report.body.schedules[0].deleted, true)
  assert.equal(report.body.schedules[0].revision, 2)
  assert.equal((await call('/api/v1/hosts/desktop-alice/mailbox', alice.access_token, { assigned: true }, 'PUT')).status, 200)
  assert.equal((await call('/api/v1/hosts/heartbeat', deviceToken, heartbeat)).body.mailbox, true)
  assert.equal((await call('/api/v1/hosts/desktop-alice/access', alice.access_token, { revoked: true }, 'PUT')).status, 403)
  assert.equal((await call('/api/v1/hosts/desktop-alice/access', admin.access_token, { revoked: true }, 'PUT')).status, 200)
  assert.equal((await call('/api/v1/hosts/heartbeat', deviceToken, heartbeat)).body.access.allowed, false)
  assert.equal((await call('/api/v1/hosts/enroll', alice.access_token, heartbeat)).status, 403)
  assert.equal((await call('/api/v1/hosts/desktop-alice/usage', deviceToken, { events: [event] })).status, 401)
  await call('/api/v1/hosts/desktop-alice/access', admin.access_token, { revoked: false }, 'PUT')
  assert.equal((await call('/api/v1/hosts/heartbeat', deviceToken, heartbeat)).body.access.allowed, true)
  await auth.updateUser({ orgId: principal.orgId, userId: created.user.id, status: 'disabled' }, principal)
  assert.equal((await call('/api/v1/hosts/heartbeat', deviceToken, heartbeat)).body.access.allowed, false)
  console.log('Control plane: retired execution, device ownership, commands, crash recovery, policy, usage and revocation passed')
} finally { await app.stop(); await models.close(); await rm(root, { recursive: true, force: true }) }
