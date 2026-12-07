import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { randomBytes, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'

async function port() {
  const s = createServer().listen(0,'127.0.0.1')
  await once(s,'listening')
  const p = s.address().port
  await new Promise(resolve => s.close(resolve))
  return p
}

// Seed a published legacy release, configure its secret through the reference API,
// then run the unmodified App Gateway, finance MCP adapter and finance HTTP service.
export async function appFixture(dir, env, gatewayBinary, adapterBinary) {
  const gatewayPort = await port()
  const adapterPort = await port()
  const upstreamPort = await port()
  const instance = randomUUID()
  const key = randomBytes(24).toString('hex')
  const gatewayOrigin = 'http://127.0.0.1:'+gatewayPort
  const children = []
  const catalog = JSON.parse(await readFile(new URL('../../examples/server-app-finance/market.json',import.meta.url),'utf8'))
  const release = catalog.apps[0]
  env.MOSS_SERVER_APP_GATEWAY_SECRET = randomBytes(32).toString('hex')
  env.MOSS_SERVER_APP_GATEWAY_URL = gatewayOrigin
  function service(binary,args,extra) {
    const proc = spawn(binary,args,{env:{...env,...extra},stdio:'ignore'})
    children.push({proc, done:once(proc,'exit')})
  }
  const dbPath = join(dir,'moss-server.db')
  const headers = token => ({authorization:'Bearer '+token,'content-type':'application/json'})
  let snapshot
  async function directory(base,login){
    return Promise.all(["server-apps","admin/server-apps","admin/server-apps/audience-options","admin/server-apps/"+instance+"/versions"].map(async path=>{const response=await fetch(base+"/api/v1/"+path,{headers:headers(login.access_token)});assert.equal(response.status,200);return response.json()}))
  }
  return {
    async seed(base,login) {
      const db = new DatabaseSync(dbPath)
      try {
        db.prepare('INSERT INTO server_apps (id,org_id,product,release_json,state) VALUES (?,?,?,?,?)')
          .run(instance,login.organization.id,release.id,JSON.stringify(release),'published')
      } finally { db.close() }
      const res = await fetch(base+'/api/v1/admin/server-apps/'+instance+'/configure',
        {method:'POST',headers:headers(login.access_token),body:JSON.stringify({key,revision:1})})
      assert.equal(res.status,200, 'Node must configure the installed App fixture')
      snapshot=await directory(base,login)
    },
    async verify(base,login) {
      const actual=await directory(base,login)
      assert.deepEqual(actual.slice(0,2),snapshot.slice(0,2))
      assert.deepEqual(actual[3],snapshot[3])
      assert.ok(actual[2].users.some(u=>u.id===login.user.id))
      service(process.execPath,[fileURLToPath(new URL('../../examples/server-app-finance/upstream.mjs',import.meta.url))],{
        FINANCE_DEMO_KEY:key,PORT:String(upstreamPort),
      })
      service(adapterBinary,[],{FINANCE_DEMO_KEY:key,MOSS_FINANCE_DEMO_UPSTREAM:'http://127.0.0.1:'+upstreamPort,
        MOSS_FINANCE_DEMO_LISTEN:'127.0.0.1:'+adapterPort})
      service(gatewayBinary,[],{MOSS_SERVER_APP_CONTROL_URL:base,MOSS_SERVER_APP_LISTEN:'127.0.0.1:'+gatewayPort,
        MOSS_SERVER_APP_RECEIPT_DIR:join(dir,'receipts'),
        MOSS_SERVER_APP_UPSTREAMS:JSON.stringify({[release.adapter]:'http://127.0.0.1:'+adapterPort+'/mcp'})})
      for (const url of ['http://127.0.0.1:'+upstreamPort,'http://127.0.0.1:'+adapterPort,gatewayOrigin]) {
        for(let i=0;i<100;i++){
          try {await fetch(url);break} catch(error){if(i===99)throw error}
          await delay(50)
        }
      }
      const binding = await fetch(base+'/api/v1/server-app-bindings',{method:'POST',headers:headers(login.access_token),
        body:JSON.stringify({instanceId:instance,sessionId:'compatibility-test',generation:1})})
      assert.equal(binding.status,200)
      const {token,path} = await binding.json()
      const call = name => fetch(base+path,{method:'POST',headers:headers(token),
        body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:{}}})})
      const res = await call('expense_status')
      assert.equal(res.status,200)
      const payload = await res.json()
      assert.ok(!payload.error && !payload.result.isError)
      assert.match(JSON.stringify(payload.result),/已审核，待打款/)
      assert.equal((await call('unpublished')).status,403)
      const db = new DatabaseSync(dbPath,{readOnly:true})
      try {
        assert.deepEqual(db.prepare('SELECT operation,outcome FROM server_app_audit WHERE session_ref=? ORDER BY created_at').all('compatibility-test')
          .map(row=>[row.operation,row.outcome]),[['tools/call/expense_status','ok'],['unsupported-method-or-capability','denied']])
      } finally { db.close() }
      for (const [kind,target] of [['connection'],['skill',release.skill?.uri ?? release.skills?.[0]?.uri],['prompt',release.prompt ?? release.prompts?.[0]]]) {
        const preview=await fetch(base+'/api/v1/admin/server-apps/'+instance+'/preview',{method:'POST',headers:headers(login.access_token),body:JSON.stringify({kind,target,generation:1})})
        assert.equal(preview.status,200,kind+' preview failed')
        assert.ok((await preview.json()).text)
      }
      const audit=await fetch(base+'/api/v1/admin/server-apps/audit?operation=tools/call',{headers:headers(login.access_token)})
      assert.ok((await audit.json()).events.some(e=>e.session_ref==='compatibility-test'))
      const csv=await fetch(base+'/api/v1/admin/server-apps/audit?format=csv&search=compatibility-test',{headers:headers(login.access_token)})
      assert.match(await csv.text(),/tools\/call\/expense_status/)
      console.log('PASS App preview through the original MCP Gateway: connection, skill, prompt, audit query and CSV')
      console.log('PASS published App: Node-stored key → Go binding → App Gateway → finance tool, denied capability and audit')
    },
    async close() {
      for(const {proc} of children) proc.kill()
      await Promise.all(children.map(child=>child.done))
    },
  }
}
