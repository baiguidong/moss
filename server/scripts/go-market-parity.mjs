import assert from 'node:assert/strict'
import { generateKeyPairSync, sign } from 'node:crypto'
import { once } from 'node:events'
import { writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { join } from 'node:path'

export async function marketFixture(dir,env){
  const {publicKey,privateKey}=generateKeyPairSync('ed25519')
  const path=join(dir,'market-public.pem')
  await writeFile(path,publicKey.export({format:'pem',type:'spki'}))
  const release={adapter:'finance/demo',id:'parity-app',executionTarget:'server',version:'1',displayName:'测试 & <app>',description:'',
    tool:'lookup',prompt:'report',skill:{name:'test',uri:'moss://test'}}
  const latest={...release,version:'2'}
  let apps=[release,latest],state='online'
  const server=createServer((req,res)=>{
    if(state==='offline'){res.writeHead(503);res.end();return}
    const catalog=JSON.stringify({schemaVersion:1,apps})
    const signature=sign(null,Buffer.from(catalog),privateKey).toString('base64')
    res.end(JSON.stringify({catalog,signature:state==='invalid'?signature.split('').reverse().join(''):signature}))
  })
  server.listen(0,'127.0.0.1');await once(server,'listening')
  env.MOSS_SERVER_APP_MARKET_URL='http://127.0.0.1:'+server.address().port
  env.MOSS_SERVER_APP_MARKET_PUBLIC_KEY_FILE=path
  return {release,latest,async verify(request,token,toGo,toNode){
    const call=async(status=200)=>{const res=await request('/api/v1/admin/server-apps/market','GET',undefined,token);assert.equal(res.status,status,JSON.stringify(res.body.error));return res.body}
    const old=await call();assert.equal(old.apps.length,2)
    await toGo()
    state='offline';assert.deepEqual(await call(),{...old,offline:true})
    state='invalid';await call(502)
    state='online';assert.deepEqual((await call()).apps,old.apps)
    apps=[{...release,description:'changed'},latest];await call(502)
    apps=[release,latest,{...release,id:'new-go-item'}]
    const fresh=await call()
    await toNode()
    state='offline';assert.deepEqual(await call(),{...fresh,offline:true})
    state='online';assert.deepEqual((await call()).apps,fresh.apps)
    const api=async(path,method='GET',body,status=200,who=token)=>{
      const res=await request('/api/v1/'+path,method,body && JSON.stringify(body),who)
      assert.equal(res.status,status,method+' '+path+' '+res.body?.error)
      return res.body
    }
    const payload={id:release.id,version:'1',instanceName:'parity'}
    const {instanceId}=await api('admin/server-apps/install','POST',payload)
    const item=async()=> (await api('admin/server-apps')).apps.find(x=>x.instanceId===instanceId)
    const act=(verb,data,status)=>api('admin/server-apps/'+instanceId+'/'+verb,'POST',data,status)
    await toGo()
    assert.deepEqual(await api('admin/server-apps/install','POST',payload),{instanceId})
    await act('publish',{},409)
    await act('configure',{key:'synthetic-app-secret'})
    await act('publish',{})
    const employee=(await api('users','POST',{name:'app-employee',password:'fixture-pass'})).user
    const employeeToken=(await api('auth/login','POST',{username:'app-employee',password:'fixture-pass'})).access_token
    await api('admin/server-apps/install','POST',payload,403,employeeToken)
    const binder=()=>api('server-app-bindings','POST',{sessionId:'parity',instanceId,generation:1},200,employeeToken)
    const original=await binder()
    assert.ok(original.token)
    await act('audience',{expectedRevision:(await item()).revision,audience:{mode:'selected',users:[],roles:[],departments:[]}})
    assert.ok(!(await api('server-apps','GET',undefined,200,employeeToken)).apps.some(x=>x.instanceId===instanceId))
    await api('server-app-bindings','POST',{sessionId:'parity',instanceId,generation:1},403,employeeToken)
    await act('audience',{expectedRevision:(await item()).revision,audience:{mode:'selected',users:[employee.id],roles:[],departments:[]}})
    await binder()
    await act('tool-audience',{tool:'lookup',expectedRevision:(await item()).revision,audience:{mode:'selected',users:[employee.id],roles:[],departments:[]}})
    await act('stage',{version:'2',expectedRevision:-1},409)
    await act('stage',{version:'2',expectedRevision:(await item()).revision})
    await act('discard',{expectedRevision:(await item()).revision})
    assert.equal((await item()).pending,null)
    await act('stage',{version:'2',expectedRevision:(await item()).revision})
    await act('publish',{expectedRevision:(await item()).revision})
    assert.equal((await item()).generation,2)
    assert.equal((await item()).version,'2')
    await act('rollback',{expectedRevision:(await item()).revision})
    await toNode()
    const previous=await item()
    assert.equal(previous.pending.version,'1')
    await act('publish',{expectedRevision:previous.revision})
    assert.equal((await item()).generation,3)
    assert.deepEqual((await item()).configuredKeys,['key'])
    await toGo()
    await act('disable',{})
    await act('uninstall',{})
    assert.equal(await item(),undefined)
    await toNode()
    assert.equal(await item(),undefined)
    console.log('PASS App lifecycle: Node install, Go configure, restrict audience, publish, stage and rollback, Node activate, Go uninstall')
    console.log('PASS signed App market: Node/Go version hashes, offline cache, altered signature and immutable versions')
  },async close(){server.closeAllConnections();await new Promise(resolve=>server.close(resolve))}}
}
