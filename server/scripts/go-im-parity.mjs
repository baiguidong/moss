import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { createServer } from 'node:http'

export async function verifyOpenIM(request,token,toGo,toNode) {
  const cfg = {enabled:true,wsUrl:'wss://im.test',instanceId:'integration',secret:randomUUID(),webhookSecret:randomUUID(),requestTimeoutMs:1000}
  const accounts = new Set()
  const revoked = []
  let failLogout = true
  let slow = false
  const upstream = createServer(async (req,res) => {
    let raw = ''
    for await(const chunk of req) raw += chunk
    const data = JSON.parse(raw)
    let output = {}
    assert.ok(req.headers.operationid)
    if(req.url === '/auth/get_admin_token') {
      assert.equal(data.secret,cfg.secret)
      if(slow) return
      output = {token:'admin',expireTimeSeconds:3600}
    } else {
      assert.equal(req.headers.token,'admin')
      switch(req.url){
        case '/user/account_check': output={results:data.checkUserIDs.map(userID=>({userID,accountStatus:accounts.has(userID)?1:0}))};break
        case '/user/user_register': for(const u of data.users)accounts.add(u.userID);break
        case '/user/update_user_info':assert.ok(accounts.has(data.userInfo.userID));break
        case '/auth/get_user_token':assert.ok(accounts.has(data.userID));output={token:'synthetic-session',expireTimeSeconds:7200};break
        case '/auth/force_logout':
          revoked.push([data.userID,data.platformID])
          if(failLogout && data.platformID===4){res.end(JSON.stringify({errCode:500,errMsg:'retry'}));return}
          break
        default:throw Error('Unexpected OpenIM route')
      }
    }
    res.end(JSON.stringify({errCode:0,data:output}))
  })
  upstream.listen(0,'127.0.0.1')
  await once(upstream,'listening')
  cfg.apiUrl = 'http://127.0.0.1:'+upstream.address().port
  const call = async (path,method='GET',body,status=200) => {
    const result = await request('/api/v1/'+path,method,body && JSON.stringify(body),token)
    assert.equal(result.status,status,method+' '+path.replace(cfg.webhookSecret,'[test]')+' '+result.body?.error)
    return result.body
  }
  const settings = openIM=>call('settings/system','PATCH',{openIM})
  const callback = (name,body)=>call('im/openim-callback/'+cfg.webhookSecret+'/callbackBefore'+name+'Command','POST',body)
  try{
    assert.equal((await call('im/health')).enabled,false)
    await settings(cfg)
    const employee = (await call('users','POST',{name:'im-parity',password:'fixture-pass'})).user
    const employeeId = (await call('im/direct-session','POST',{user_id:employee.id})).userID
    const session = await call('im/session','POST',{platform_id:4})
    const directory = await call('im/directory?limit=1')
    const nextPage = await call('im/directory?cursor='+directory.nextCursor)
    const group = (await callback('CreateGroup',{ownerUserID:session.userID,initMemberList:[{userID:employeeId}]})).groupID
    assert.ok(group)
    await toGo()
    assert.deepEqual(await call('im/directory?limit=1'),directory)
    assert.deepEqual(await call('im/directory?cursor='+directory.nextCursor),nextPage)
    await call('im/directory?cursor=bad','GET',undefined,400)
    assert.deepEqual(await call('im/session','POST',{platform_id:4}),session)
    assert.equal((await call('im/health')).connected,true)
    assert.equal((await callback('SendGroupMsg',{sendID:employeeId,groupID:group})).errCode,0)
    assert.equal((await callback('SendSingleMsg',{sendID:employeeId,recvID:'unknown'})).errCode,403)
    await call('im/openim-callback/wrong/command','POST',{},404)
    const patch = (body,status)=>call('users/'+employee.id,'PATCH',body,status)
    assert.match((await patch({status:'disabled'},502)).error,/1\/8/)
    assert.equal((await callback('SendGroupMsg',{sendID:employeeId,groupID:group})).errCode,403)
    failLogout=false
    await patch({status:'disabled'})
    assert.deepEqual(revoked.slice(-8).map(r=>r[1]).sort(),[1,2,3,4,5,6,7,8])
    await patch({status:'active'})
    assert.equal((await callback('SendSingleMsg',{sendID:employeeId,recvID:session.userID})).errCode,0)
    await call('users/'+employee.id,'DELETE')
    assert.equal(revoked.length,24)
    slow=true
    await settings({...cfg,adminUserId:'uncached'})
    await call('im/health','GET',undefined,502)
    slow=false
    await settings(cfg)
    const group2=(await callback('CreateGroup',{ownerUserID:session.userID})).groupID
    assert.ok(group2)
    await toNode()
    assert.equal((await callback('SendGroupMsg',{sendID:session.userID,groupID:group2})).errCode,0)
    assert.equal((await callback('JoinGroup',{applyID:employeeId,groupID:group})).errCode,403)
    console.log('PASS OpenIM Node → Go → Node: sessions, directory revision, callbacks, group ownership, disable retry, 8-platform logout, delete and timeout')
  } finally {
    upstream.closeAllConnections()
    await new Promise(resolve=>upstream.close(resolve))
  }
}
