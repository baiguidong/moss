import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
const base = process.env.MOSS_DEMO_URL || 'http://127.0.0.1:43241'
const { admin:password } = JSON.parse(await readFile(process.argv[2],'utf8'))
const login = await fetch(base+'/api/v1/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({username:'demo-admin',password})})
const token=(await login.json()).access_token
async function api(path, data) {
  const res=await fetch(base+'/api/v1/admin/server-apps'+path,{method:data?'POST':'GET',headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:data&&JSON.stringify(data)})
  assert.equal(res.status,200,path)
  return res.json()
}
const page=await api('/market?limit=1&offset=0'), next=await api('/market?limit=1&offset=1')
assert.equal(page.apps.length,1)
assert.equal(next.apps.length,1)
assert.notDeepEqual(page.apps,next.apps)
const primary=(await api('')).apps.find(app=>app.id==='moss.finance-demo' && !app.instanceName)
const spec={id:primary.id,version:primary.version,instanceName:'验收-'+randomUUID().slice(0,8)}
const {instanceId}=await api('/install',spec)
try {
  assert.notEqual(primary.instanceId,instanceId)
  assert.equal((await api('/install',spec)).instanceId,instanceId)
  const other=(await api('')).apps.find(a=>a.instanceId===instanceId)
  assert.equal(other.configured,false)
  assert.equal(other.state,'draft')
  assert.equal(other.instanceName,spec.instanceName)
} finally {
  await api('/'+instanceId+'/uninstall',{})
}
assert.deepEqual((await api('')).apps.find(a=>a.instanceId===primary.instanceId),primary)
console.log('PASS named installation isolation and retry, default instance preserved, paginated signed catalog')
