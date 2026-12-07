// Compare a Node reference bundle and a Go binary using disposable local state.
// Usage: node server/scripts/test-go-control-plane.mjs <reference.mjs> <go-binary>
import assert from 'node:assert/strict'
import { marketFixture } from './go-market-parity.mjs'
import { verifyTrace } from './go-trace-parity.mjs'
import { verifyManaged } from './go-managed-parity.mjs'
import { verifyArchives } from './go-archive-parity.mjs'
import { ragFixture } from './go-ragflow-parity.mjs'
import { verifyOpenIM } from './go-im-parity.mjs'
import { exerciseSettings } from './go-settings-parity.mjs'
import { modelFixture } from './go-model-parity.mjs'
import { seedHost } from './go-host-parity.mjs'
import { organizationChanges } from './go-organization-parity.mjs'
import { authorizationCode, exchange } from './go-oidc-parity.mjs'
import { spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { randomBytes } from 'node:crypto'

const [reference, binary, gateway, adapter, webGateway] = process.argv.slice(2).map(path => resolve(path))
if (!reference || !binary) throw new Error('Expected Node reference bundle and Go binary')
const dir = await mkdtemp(join(tmpdir(), 'moss-go-parity-'))
const env = { HOME: dir, PATH: process.env.PATH, MOSS_SERVER_HOME: dir, MOSS_HIDE_BOOTSTRAP_SECRETS: '1' }
// Optional disposable MySQL service on an isolated test network.
const mysqlHost = process.env.MOSS_PARITY_MYSQL_HOST
if (mysqlHost) {
  env.MOSS_DB_USER = 'parity'
  env.MOSS_DB_PASSWORD = process.env.MOSS_PARITY_MYSQL_PASSWORD
  assert.ok(env.MOSS_DB_PASSWORD)
}
const database = mysqlHost ? { driver: 'mysql', host: mysqlHost, database: 'parity' } : undefined
env.MOSS_OAUTH_WEB_CALLBACKS = 'https://web.example.test/callback'
env.MOSS_OIDC_TRUSTED_REDIRECT_URIS = env.MOSS_OAUTH_WEB_CALLBACKS
env.MOSS_OIDC_WEB_CLIENT_SECRET = randomBytes(32).toString('hex')
env.MOSS_OIDC_NEW_API_CLIENT_SECRET = randomBytes(32).toString('hex')
const password = randomBytes(24).toString('hex')
let child
let stopped
let base
async function start(command, args) {
  const socket = createServer()
  socket.listen(0, '127.0.0.1')
  await once(socket, 'listening')
  const port = socket.address().port
  await new Promise(resolve => socket.close(resolve))
  await writeFile(join(dir, 'server.json'), JSON.stringify({
    database, ragflow:rag?.config, cloudStorage: { enabled: true, endpoint: 'http://silo:9000' }, server: { host: '127.0.0.1', port }, bootstrapAdmin: { username: 'admin', password },
  }), { mode: 0o600 })
  base = 'http://127.0.0.1:' + port
  child = spawn(command, args, { env, stdio: ['ignore', 'ignore', 'pipe'] })
  let diagnostic = ''
  child.stderr.on('data', chunk => { diagnostic = (diagnostic + chunk).slice(-4000) })
  stopped = once(child, 'exit')
  for (let i = 0; i < 150; i++) {
    if (child.exitCode !== null) throw new Error('Server exited during startup: ' + child.exitCode + '\n' + diagnostic.replaceAll(password, '[test password]').replaceAll(env.MOSS_DB_PASSWORD || password, '[test password]'))
    try {
      if ((await fetch(base + '/readyz')).ok) return
    } catch {}
    await delay(100)
  }
  throw new Error('Server startup timed out')
}
async function stop() {
  if (!child) return
  child.kill('SIGTERM')
  const timer = setTimeout(() => child.kill('SIGKILL'), 10000)
  try { await stopped } finally { clearTimeout(timer); child = undefined }
}
async function request(path, method = 'GET', body, token) {
  const response = await fetch(base + path, {
    method, body, redirect: 'manual',
    headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(token ? {authorization:'Bearer '+token} : {}) },
  })
  const text = await response.text()
  return {
    status: response.status, type: response.headers.get('content-type'),
    cache: response.headers.get('cache-control'), redirect: response.headers.get('location'),
    body: text ? JSON.parse(text) : null,
  }
}
async function observe(token, goRuntime = false) {
  const results = []
  for (const path of ['/', '/healthz', '/readyz']) {
    for (const method of ['GET','HEAD']) {
      const response = await request(path,method)
      // Go exposes its build version in addition to the v0.1.60 health fields.
      if (path === '/healthz' && method === 'GET') {
        if (goRuntime) assert.match(response.body.version, /^(?:dev|[0-9]+\.[0-9]+\.[0-9]+(?:[-+].*)?)$/)
        delete response.body.version
      }
      results.push(response)
    }
  }
  for (const body of [JSON.stringify({token}), '{"token":"invalid"}', '{}', '[]', 'null', '{']) {
    results.push(await request('/api/v1/auth/introspect','POST',body))
  }
  for (const path of ['users','departments','directory','roles','permissions','bootstrap','admin/cloud-workers',
    'settings/remote-managed','policy-limits','sessions']) {
    results.push(await request('/api/v1/'+path,'GET',undefined,token))
    results.push(await request('/api/v1/'+path))
  }
  return results
}
let app,worker,model,rag,market
try {
  market=await marketFixture(dir,env)
  rag=await ragFixture()
  model=await modelFixture(env)
  if (webGateway) {
    const {workerFixture}=await import('./go-worker-parity.mjs')
    worker=await workerFixture(webGateway,env)
  }
  if (gateway && adapter) {
    assert.ok(!mysqlHost, 'App fixture uses an isolated SQLite database')
    const {appFixture} = await import('./go-app-parity.mjs')
    app = await appFixture(dir,env,gateway,adapter)
  }
  if (process.env.MOSS_PARITY_FRESH_GO === '1') {
    await start(binary,[])
    const initial = await request('/api/v1/auth/login','POST',JSON.stringify({username:'admin',password}))
    assert.equal(initial.status,200)
    await stop()
  }
  await start(process.execPath, [reference])
  function cli(command,args,input) {
    const result = spawnSync(command,args,{env,input,encoding:'utf8'})
    assert.equal(result.status,0, 'credential CLI failed')
    return result.stdout
  }
  const storage = ['cloud-storage','init-credentials']
  const original = cli(process.execPath,[reference,...storage])
  assert.ok(cli(binary,storage) === original,'Go must read Node credentials')
  const key = randomBytes(20).toString('hex')
  cli(binary,['cloud-storage','set-credentials'],JSON.stringify({accessKeyId:'parity',secretAccessKey:key}))
  assert.ok(cli(process.execPath,[reference,...storage]) === 'parity\n'+key+'\n','Node must read Go credentials')
  const login = await request('/api/v1/auth/token','POST',JSON.stringify({username:'admin',password}))
  assert.equal(login.status,200)
  if(app) await app.seed(base,login.body)
  const token = login.body.access_token
  const desktopCode = await authorizationCode(base,password,'moss-desktop')
  await worker?.verify(request,token)
  const host=await seedHost(request,token,model)
  const settings = await exerciseSettings(dir,request,token)
  const expectedChanges = await organizationChanges(request,token)
  const expected = await observe(token)
  assert.equal(expected[6].body.active,true)
  await stop()
  await start(binary, [])
  assert.deepEqual((await request('/api/v1/settings/system','GET',undefined,token)).body,settings.final)
  assert.deepEqual(await exerciseSettings(dir,request,token),settings)
  if(app) await app.verify(base,login.body)
  assert.deepEqual(await organizationChanges(request,token),expectedChanges)
  console.log("PASS organization write parity ("+expectedChanges.length+" requests on each runtime)")
  await worker?.verify(request,token)
  if(worker) console.log("PASS Web Gateway Unix socket: list, update rejection and ticket issuance on Node and Go")
  const actual = await observe(token, true)
  assert.deepEqual(actual,expected)
  await host.verify()
  const refresh = token => request('/api/v1/auth/token','POST',JSON.stringify({grant_type:'refresh_token',refresh_token:token}))
  const desktopSession = await exchange(base,desktopCode)
  const replay = await fetch(base+'/oidc/token',{method:'POST',body:desktopCode})
  assert.equal(replay.status,400)
  const web = await authorizationCode(base,password,'moss-web')
  const unauth = await fetch(base+'/oidc/token',{method:'POST',body:web})
  assert.equal(unauth.status,401)
  await exchange(base,web,env.MOSS_OIDC_WEB_CLIENT_SECRET)
  const newApiCode = await authorizationCode(base,password,'new-api')
  const goSession = await refresh(login.body.refresh_token)
  assert.equal(goSession.status,200)
  assert.deepEqual({...goSession.body.user,lastLoginAt:0},{...login.body.user,lastLoginAt:0})
  assert.deepEqual(goSession.body.organization,login.body.organization)
  assert.deepEqual(goSession.body.scopes,login.body.scopes)
  assert.ok(goSession.body.refresh_token !== login.body.refresh_token)
  const own = await request('/api/v1/auth/login','POST',JSON.stringify({username:'admin',password}))
  assert.equal(own.status,200)
  assert.equal((await request('/api/v1/auth/login','POST',JSON.stringify({username:'admin',password:'wrong'}))).status,401)
  const raced = await Promise.all([refresh(own.body.refresh_token), refresh(own.body.refresh_token)])
  assert.deepEqual(raced.map(x => x.status).sort(), [200,400])
  const revoked = raced.find(x => x.status === 200).body.refresh_token
  assert.equal((await refresh(revoked)).status,400)
  await stop()
  await start(process.execPath,[reference])
  assert.deepEqual((await request('/api/v1/settings/system','GET',undefined,token)).body,settings.final)
  console.log('PASS Node → Go → Node settings, nested file format, model catalog and snapshot limits')
  await host.rollback()
  await exchange(base,newApiCode,env.MOSS_OIDC_NEW_API_CLIENT_SECRET)
  await exchange(base,new URLSearchParams({client_id:'moss-desktop',grant_type:'refresh_token',refresh_token:desktopSession.refresh_token}))
  console.log('PASS OIDC: desktop, Web and New API protocols, authorization-code handover, PKCE and RS256 signatures')
  const introspection = await request('/api/v1/auth/introspect','POST',JSON.stringify({token:goSession.body.access_token}))
  assert.deepEqual(introspection,expected[6])
  assert.equal((await refresh(goSession.body.refresh_token)).status,200)
  assert.equal((await refresh(revoked)).status,400)
  const toGo = async()=>{await stop();await start(binary,[])}
  const toNode = async()=>{await stop();await start(process.execPath,[reference])}
  await verifyOpenIM(request,token,toGo,toNode)
  await rag.verify(request,()=>base,token,toGo,toNode)
  await verifyArchives(dir,request,token,toGo,toNode)
  await verifyTrace(dir,request,token,toGo,toNode)
  await verifyManaged(dir,request,token,toGo,toNode)
  await market.verify(request,token,toGo,toNode)
  console.log('PASS '+(mysqlHost?'MySQL':'SQLite')+' Node → Go → Node: HTTP parity, password, access token, refresh rotation, concurrent reuse and rollback')
} finally {
  await stop()
  await app?.close()
  await worker?.close()
  await model?.close()
  await rag?.close()
  await market?.close()
  await rm(dir,{recursive:true,force:true})
}
