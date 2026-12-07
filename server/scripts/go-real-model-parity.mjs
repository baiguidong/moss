// Runs inside test-go-new-api.sh's private network with a fresh New API installation.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

const upstream = 'http://parity-model:3000'
const base = 'http://127.0.0.1:43017'
const dir = await mkdtemp('/tmp/moss-model-test-')
const password = randomBytes(16).toString('hex')
const env = { HOME: dir, MOSS_SERVER_HOME: dir, PATH: process.env.PATH, MOSS_HIDE_BOOTSTRAP_SECRETS: '1',
  MOSS_DB_USER:'parity', MOSS_DB_PASSWORD:process.env.MOSS_DB_PASSWORD, MOSS_NEW_API_BASE_URL: upstream, MOSS_NEW_API_ENABLED: '1', MOSS_NEW_API_INITIAL_QUOTA: '0',
  NEW_API_ADMIN_USERNAME: 'admin', NEW_API_ADMIN_PASSWORD: password }
let child, exited
async function ready(url) {
  for (let i = 0; i < 100; i++) {
    if (await fetch(url).then(r => r.ok, () => false)) return
    if (child && child.exitCode !== null) throw Error('Control plane exited during setup')
    await delay(200)
  }
  throw Error('Readiness timeout')
}
async function json(root, path, method, body, token) {
  const r = await fetch(root+path, {method, headers: {'content-type':'application/json', ...(token ? {authorization:'Bearer '+token} : {})},
    body: body === undefined ? undefined : JSON.stringify(body)})
  const data = await r.json()
  assert.ok(r.ok && data.success !== false && !data.error, method+' '+path+' '+r.status+' '+(data.message || data.error || ''))
  return data
}
async function stop() {if (child) {child.kill(); await exited; child = undefined}}
async function start(args) {
  child = spawn(args[0], args.slice(1), {env, stdio:'ignore'})
  exited = once(child,'exit')
  await ready(base+'/readyz')
}
try {
  const [reference,binary] = process.argv.slice(2)
  await ready(upstream+'/api/status')
  await json(upstream,'/api/setup','POST',{username:'admin', password,confirmPassword:password,SelfUseModeEnabled:false,DemoSiteEnabled:false})
  const login = await json(upstream,'/api/user/login','POST',{username:'admin', password})
  env.MOSS_NEW_API_API_KEY = login.data.access_token
  assert.ok(env.MOSS_NEW_API_API_KEY,'New API access token required')
  await json(upstream,'/api/channel/','POST',{mode:'single',channel:{type:1,name:'parity',key:'test-only',base_url:'http://127.0.0.1:1',
    models:'gpt-4o-mini',group:'default',status:1}},env.MOSS_NEW_API_API_KEY)
  await writeFile(join(dir,'server.json'),JSON.stringify({database:{driver:'mysql',host:'parity-db',database:'parity'},server:{host:'127.0.0.1',port:43017},bootstrapAdmin:{username:'admin',password}}))
  await start([process.execPath,reference])
  const session = await json(base,'/api/v1/auth/login','POST',{username:'admin',password})
  const api = (path,method='GET',body,token=session.access_token)=>json(base,'/api/v1/'+path,method,body,token)
  const created = await api('users','POST',{name:'Parity Employee',email:'parity@example.test',password,role:'user'})
  const employee = await api('auth/login','POST',{username:'Parity Employee',password})
  const original = await api('model-access')
  assert.ok(original.apiKey && original.availableModels.includes('gpt-4o-mini'))
  await stop()
  await start([binary])
  const managed = 'users/'+created.user.id
  const access = await api('model-access')
  assert.ok(access.apiKey === original.apiKey)
  const goAccess = await api('model-access','GET',undefined,employee.access_token)
  assert.ok(goAccess.apiKey && goAccess.availableModels.includes('gpt-4o-mini'))
  const initial = await api(managed+'/balance')
  assert.equal((await api(managed+'/recharge','POST',{amountUsd:2})).amountUsd,2)
  assert.equal((await api(managed+'/balance')).availableUsd,initial.availableUsd+2)
  const status = async () => {
    const search = await json(upstream,'/api/user/search?keyword=moss_Parity_Employee','GET',undefined,env.MOSS_NEW_API_API_KEY)
    return search.data.items.find(row=>row.remark.endsWith(':'+created.user.id))?.status
  }
  // This New API image requires additional verification for account disable.
  // Compare the business outcome across runtimes, including the persisted Moss status.
  async function disable() {
    const res = await fetch(base+'/api/v1/'+managed, {method:'PATCH', headers:{authorization:'Bearer '+session.access_token,'content-type':'application/json'}, body:JSON.stringify({status:'disabled'})})
    const data = await res.json()
    if (res.ok) {
      assert.equal(await status(),2)
    } else {
      assert.equal(res.status,403)
      assert.equal(data.error,'Additional verification required')
      // The Compose reconciler mirrors Moss account state independently of the HTTP call.
      for (let i=0; i<40 && await status()!==2; i++) await delay(500)
      assert.equal(await status(),2,'The deployment reconciler must disable the upstream account')
    }
    const users = await api('users')
    assert.equal(users.users.find(user=>user.id===created.user.id).status,'disabled')
    return {status:res.status, error:data.error}
  }
  const goDisable = await disable()
  await api(managed,'PATCH',{status:'active'})
  await stop()
  await start([process.execPath,reference])
  assert.deepEqual(await disable(),goDisable)
  await api(managed,'PATCH',{status:'active'})
  for (let i=0; i<40 && await status()!==1; i++) await delay(500)
  assert.equal(await status(),1)
  console.log('Compared disable responses on real New API: HTTP '+goDisable.status)
  const restored = await api('model-access','GET',undefined,employee.access_token)
  assert.ok(restored.apiKey === goAccess.apiKey)
  assert.equal((await api(managed+'/balance')).availableUsd,initial.availableUsd+2)
  console.log('PASS isolated real New API: both runtimes provisioned accounts, shared encrypted keys, quota and upstream status handling')
} finally {
  await stop()
  await rm(dir,{recursive:true,force:true})
}
