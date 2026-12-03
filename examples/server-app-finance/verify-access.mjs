// Run after verify.mjs in its dedicated demo tenant.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'
const base = process.env.MOSS_DEMO_URL || 'http://127.0.0.1:43241'
const replica = process.env.MOSS_DEMO_REPLICA_URL || base
const accounts = JSON.parse(await readFile(process.argv[2], 'utf8'))
async function api(path, token, method = 'GET', body, status = 200, origin = base) {
  const res = await fetch(origin + '/api/v1/' + path, {
    headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) },
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  assert.equal(res.status, status, method + ' ' + path)
  return res.json()
}
const login = async (username, password) =>
  (await api('auth/login', null, 'POST', { username, password })).access_token
const admin = await login('demo-admin', accounts.admin)
const a = await login('demo-member-a', accounts.a)
const b = await login('demo-member-b', accounts.b)
const manage = 'admin/server-apps'
const installed = async () => (await api(manage, admin)).apps.find((app) => app.id === 'moss.finance-demo')
const app = await installed()
const { users } = await api('users', admin)
const alice = users.find((user) => user.name === 'demo-member-a')
const bob = users.find((user) => user.name === 'demo-member-b')
const originalDepartment = bob.departmentId ?? null
const bind = (user, sessionId, status = 200) =>
  api(
    'server-app-bindings',
    user,
    'POST',
    {
      sessionId,
      instanceId: app.instanceId,
      generation: app.generation,
    },
    status,
    replica,
  )
async function call(lease, status) {
  const res = await fetch(base + lease.path, {
    method: 'POST',
    headers: {
      authorization: 'Bearer ' + lease.token,
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
    },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: { name: 'expense_status', arguments: {} },
    }),
  })
  assert.equal(res.status, status, 'gateway tool request')
  if (status === 200) assert.equal((await res.json()).result?.structuredContent?.synthetic, true)
}
const selected = (values) => ({ mode: 'selected', users: [], departments: [], roles: [], ...values })
const setAudience = async (audience, status = 200) =>
  api(
    manage + '/' + app.instanceId + '/audience',
    admin,
    'POST',
    {
      audience,
      expectedRevision: (await installed()).revision,
    },
    status,
    replica,
  )
const catalog = async (user) =>
  (await api('server-apps', user)).apps.some((item) => item.instanceId === app.instanceId)
const setDepartment = (department_id) => api('users/' + bob.id, admin, 'PATCH', { department_id })
const dept = (await api('departments', admin, 'POST', { name: 'Server App 验收 ' + Date.now() })).department
try {
  await setAudience(selected({ users: [alice.id] }))
  assert.ok(await catalog(a))
  assert.equal(await catalog(b), false)
  await bind(b, 'denied', 403)
  const first = await bind(a, 'session-one')
  const second = await bind(a, 'session-two')
  assert.notEqual(first.token, second.token)
  await call(first, 200)
  if (process.argv.includes('--restart-demo')) {
    assert.equal(base, 'http://127.0.0.1:43241')
    execFileSync(
      'ssh',
      ['root@10.0.1.181', 'cd /data/moss-server-app-demo && docker compose restart -t 2 control'],
      { stdio: 'ignore' },
    )
    for (let i = 0; i < 80; i++) {
      if (
        await fetch(base + '/readyz').then(
          (r) => r.ok,
          () => false,
        )
      )
        break
      await delay(250)
    }
    await call(first, 200)
    console.log('PASS issued binding survives control-plane restart')
  }
  await api('server-app-bindings', b, 'DELETE', { token: first.token }, 200, replica)
  await call(first, 200)
  await api('server-app-bindings', a, 'DELETE', { token: first.token }, 200, replica)
  await call(first, 403)
  await call(second, 200)
  await setAudience(selected({ users: ['unknown-user'] }), 400)
  await setDepartment(dept.id)
  await setAudience(selected({ departments: [dept.id] }))
  await call(second, 403)
  assert.ok(await catalog(b))
  const departmentBinding = await bind(b, 'department')
  await call(departmentBinding, 200)
  await setDepartment(originalDepartment)
  assert.equal(await catalog(b), false)
  await call(departmentBinding, 403)
  await setAudience(selected({ roles: bob.roleIds }))
  assert.ok(await catalog(b))
  const byRole = await bind(b, 'role')
  await api('users/' + bob.id, admin, 'PATCH', { status: 'disabled' })
  await call(byRole, 401)
  if (base !== replica) console.log('PASS cross-replica binding issuance and revocation')
  console.log(
    'PASS employee, direct department, role, real-time transfers, disabled user, session-specific revocation',
  )
} finally {
  await api('users/' + bob.id, admin, 'PATCH', { status: 'active', department_id: originalDepartment })
  await setAudience(app.audience)
  await api('departments/' + dept.id, admin, 'DELETE')
}

const { role } = await api('roles', admin, 'POST', { name: 'Server App 审计验收 ' + Date.now(), permissions: ['server-apps:audit'] })
try {
  await api('users/' + bob.id, admin, 'PATCH', { role_ids: [role.id] })
  const auditor = await login('demo-member-b', accounts.b)
  assert.ok((await api(manage + '/audit', auditor)).events.length)
  await api(manage, auditor, 'GET', undefined, 403)
  await api(manage + '/market', auditor, 'GET', undefined, 403)
  await api(manage + '/' + app.instanceId + '/publish', auditor, 'POST', {}, 403)
  await api('server-apps', auditor, 'GET', undefined, 403)
  await api('users/' + bob.id, admin, 'PATCH', { role_ids: bob.roleIds })
  await api(manage + '/audit', auditor, 'GET', undefined, 403)
  console.log('PASS delegated audit-only access and live scope revocation')
} finally {
  await api('users/' + bob.id, admin, 'PATCH', { role_ids: bob.roleIds })
  await api('roles/' + role.id, admin, 'DELETE')
}
