// Run against the isolated demo while its publisher is live, stopped, or serving an invalid signature.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
const [file, state] = process.argv.slice(2)
assert.ok(['live', 'offline', 'invalid'].includes(state))
const base = (process.env.MOSS_DEMO_URL || 'http://127.0.0.1:43241') + '/api/v1/'
const { admin: password } = JSON.parse(await readFile(file, 'utf8'))
const login = await fetch(base + 'auth/login', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ username: 'demo-admin', password }),
})
assert.equal(login.status, 200)
const headers = {
  authorization: 'Bearer ' + (await login.json()).access_token,
  'content-type': 'application/json',
}
const list = await fetch(base + 'admin/server-apps/market', { headers })
assert.equal(list.status, state === 'invalid' ? 502 : 200)
if (list.ok) {
  const data = await list.json()
  assert.equal(data.offline, state === 'offline')
  assert.ok(data.verifiedAt > 0)
  assert.ok(data.apps.some((r) => r.id === 'moss.finance-demo' && r.version === '2.0.0'))
}
if (state !== 'live') {
  const install = await fetch(base + 'admin/server-apps/install', {
    headers,
    method: 'POST',
    body: JSON.stringify({ id: 'moss.finance-demo', version: '2.0.0' }),
  })
  assert.equal(install.status, state === 'invalid' ? 502 : 503)
}
console.log('PASS signed market ' + state)
