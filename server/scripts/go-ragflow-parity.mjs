import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { createServer } from 'node:http'

export async function ragFixture() {
  const accounts = new Map()
  let offline = false
  let failKey = false
  const upstream = createServer(async (req,res)=>{
    const path = decodeURIComponent(req.url)
    let raw = ''
    for await (const chunk of req) raw+=chunk
    const body = raw ? JSON.parse(raw) : {}
    const send = (data={})=>res.end(JSON.stringify({code:0,data}))
    if (offline) return
    if (path==='/api/v1/system/healthz') return send()
    if (path==='/api/v1/admin/login') {
      assert.equal(Buffer.from(body.password,'base64').length,256)
      res.setHeader('authorization','ragflow-admin-fixture')
      return send()
    }
    assert.equal(req.headers.authorization,'ragflow-admin-fixture')
    if (req.method==='POST' && path==='/api/v1/admin/users') {
      assert.equal(Buffer.from(body.password,'base64').length,256)
      const account = {id:randomUUID(), keys:new Set()}
      if(accounts.has(body.username)){res.statusCode=409;return res.end(JSON.stringify({code:1,message:'already exists'}))}
      accounts.set(body.username,account)
      return send({id:account.id})
    }
    const [,name,action,key] = path.match(/^\/api\/v1\/admin\/users\/([^/]+)(?:\/([^/]+))?(?:\/([^/]+))?$/) || []
    const account = accounts.get(name)
    assert.ok(account)
    if(action==='password') assert.equal(Buffer.from(body.new_password,'base64').length,256)
    if(action==='keys' && req.method==='POST') {
      if(failKey){res.statusCode=503;return res.end(JSON.stringify({code:1,message:'key service unavailable'}))}
      const token=randomUUID()
      account.keys.add(token)
      return send({tenant_id:account.id,token})
    }
    if(action==='keys' && req.method==='DELETE') assert.equal(account.keys.delete(key),true)
    if(action==='activate') assert.equal(body.activate_status,'off')
    if(!action && req.method==='DELETE') accounts.delete(name)
    send()
  })
  upstream.listen(0,'127.0.0.1')
  await once(upstream,'listening')
  const url = 'http://127.0.0.1:'+upstream.address().port
  const cfg = {enabled:true,instanceId:'rag-parity',baseUrl:url,adminUrl:url,adminPassword:randomUUID(),gatewayToken:randomUUID(),requestTimeoutMs:1000}
  return {config:cfg, async verify(request,base,token,toGo,toNode){
    const call=async (route,method='GET',body,status=200)=>{
      const res=await request('/api/v1/'+route,method,body && JSON.stringify(body),token)
      assert.equal(res.status,status,route+' '+res.body?.error)
      return res.body
    }
    const admin=(await call('auth/introspect','POST',{token})).sub
    const route='users/'+admin+'/ragflow'
    assert.equal((await call('integrations/ragflow/status')).reachable,true)
    const old=await call(route+'/credentials','POST')
    const status=await call(route)
    const employees=[]
    for(const n of ['one','two'])employees.push((await call('users','POST',{name:'rag-'+n,password:'fixture-password'})).user)
    await toGo()
    assert.deepEqual(await call(route),status)
    const creds=await call(route+'/credentials','POST')
    assert.ok(creds.password===old.password && creds.api_key===old.api_key)
    await call('integrations/ragflow/resolve','POST',{},403)
    const resolved=await fetch(base()+'/api/v1/integrations/ragflow/resolve',{method:'POST',headers:{authorization:'Bearer '+token,'x-moss-rag-gateway-token':cfg.gatewayToken}}).then(r=>r.json())
    assert.equal(resolved.permission,'manager')
    assert.ok(resolved.ragflow_api_key===old.api_key)
    const [key,pw]=await Promise.all([call(route+'/api-key','POST'),call(route+'/password','POST')])
    assert.ok(pw.password!==old.password && key.api_key!==old.api_key)
    assert.ok(!accounts.get(old.username).keys.has(old.api_key))
    const second='users/'+employees[0].id+'/ragflow'
    const created=await Promise.all([call(second+'/provision','POST'),call(second+'/credentials','POST')])
    assert.equal(accounts.size,2)
    assert.equal(created[0].ragflow_username,created[1].username)
    failKey=true
    await call('users/'+employees[1].id+'/ragflow/provision','POST',{},502)
    assert.equal(accounts.size,2)
    failKey=false
    offline=true
    assert.equal((await call('integrations/ragflow/status')).reachable,false)
    offline=false
    await toNode()
    const back=await call(route+'/credentials','POST')
    assert.ok(back.api_key===key.api_key && back.password===pw.password)
    assert.deepEqual(await call(second+'/credentials','POST'),created[1])
    console.log('PASS RAGFlow Node → Go → Node: encrypted credentials, resolve authorization, concurrent provision and rotation, cleanup and timeout')
  },async close(){upstream.closeAllConnections();await new Promise(resolve=>upstream.close(resolve))}}
}
