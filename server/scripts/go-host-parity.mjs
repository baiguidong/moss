import assert from 'node:assert/strict'

export async function seedHost(request,owner,model) {
  const report = {id:'parity-desktop',name:'Test Desktop',kind:'desktop',version:'test',platform:'linux',epoch:'epoch1'}
  async function call(path,method,body,token=owner,expected=200) {
    const res=await request('/api/v1/'+path,method,JSON.stringify(body),token)
    assert.equal(res.status,expected,method+' '+path+' '+JSON.stringify(res.body?.error))
    return res.body
  }
  const host='hosts/'+report.id
  const enrollment=await call('hosts/enroll','POST',report)
  model.check(enrollment.modelConfig)
  const device=enrollment.token
  assert.match(device,/^moss_host_/)
  const submit=(id,action='pause',expected=202)=>call(host+'/commands','POST',{id,action},owner,expected)
  const ack=(id)=>call(host+'/commands/'+id,'POST',{state:'succeeded',epoch:report.epoch},device)
  const myId=(await call('users','GET')).users.find(u=>u.role==='admin').id
  const mail={to_user_id:myId,content:'cross-runtime',client_message_id:'parity-1',subject:'handover'}
  const sentMail=await call('agent-mail/messages','POST',mail,owner,201)
  const msg='agent-mail/messages/'+sentMail.message.messageId
  await call(host+'/mailbox','PUT',{assigned:true})
  const consumer={consumer_id:'desktop'}
  const leased=await call('agent-mail/pull','POST',consumer,device)
  const lease={...consumer,lease_token:leased.leaseToken}
  assert.equal(leased.messages[0].status,'leased')
  let replyLease,replyID
  await submit('node-command')
  await call('hosts/heartbeat','POST',report,device)
  const schedule=host+'/schedules/morning'
  const config={name:'morning',prompt:'report',cron:'0 9 * * 1-5',enabled:true}
  await call(schedule,'PUT',{revision:0,config})
  const event={eventId:'request1',sessionId:'session1',model:'model-one',occurredAt:Date.now(),inputTokens:3,outputTokens:2,cacheReadTokens:1,cacheWriteTokens:0}
  await call(host+'/usage','POST',{events:[event]},device)
  let secondDevice
  let secondOwner
  const second={...report,id:"parity-cloud",kind:"cloud"}
  return {
    async verify() {
      const duplicate=await call('agent-mail/messages','POST',mail)
      assert.equal(duplicate.duplicate,true)
      assert.equal(duplicate.message.messageId,sentMail.message.messageId)
      await call('agent-mail/pull','POST',{consumer_id:'other'},device,409)
      await call('agent-mail/pull','POST',consumer,owner,403)
      const mismatch=await call(msg+'/accept','POST',{...lease,lease_token:'wrong'},device,409)
      assert.equal(mismatch.code,'AGENT_MAIL_LEASE_MISMATCH')
      await call(msg+'/accept','POST',lease,device)
      await call(msg+'/heartbeat','POST',lease,device)
      assert.equal((await call(msg+'/complete','POST',lease,device)).message.status,'completed')
      assert.equal((await call('agent-mail/recipients?query=admin','GET')).recipients[0].mode,'auto')
      await call('agent-mail/acl/'+myId,'PUT',{mode:'blocked'},owner,400)
      const pending=call('agent-mail/pull','POST',{...consumer,wait_ms:2000},device)
      const reply=await call('agent-mail/messages','POST',{reply_to:sentMail.message.messageId,content:'reply',client_message_id:'parity-2'},owner,201)
      assert.equal(reply.message.subject,'Re: handover')
      assert.equal(reply.message.hopCount,1)
      assert.equal(reply.message.threadId,sentMail.message.threadId)
      const pulled=await pending
      assert.equal(pulled.messages[0].messageId,reply.message.messageId)
      replyID=reply.message.messageId
      replyLease={...consumer,lease_token:pulled.leaseToken}
      await call('agent-mail/messages/'+replyID+'/accept','POST',replyLease,device)
      const beat=await call('hosts/heartbeat','POST',report,device)
      model.check(beat.modelConfig)
      assert.deepEqual(beat.schedules,[{id:'morning',revision:1,config,deleted:false,appliedRevision:0,error:null}])
      await call(schedule,'PUT',{revision:0,config},owner,409)
      await call(schedule,'PUT',{revision:1,config:{...config,cron:'60 9 * * 1-5'}},owner,400)
      await call(schedule,'PUT',{revision:1,config:{...config,name:'updated'}})
      await call('hosts/heartbeat','POST',{...report,schedules:[{id:'morning',revision:2}]},device)
      assert.equal((await call(host+'/schedules','GET')).schedules[0].appliedRevision,2)
      await call(host+'/usage','POST',{events:[{...event,outputTokens:7},event]},device)
      await call(host+'/usage','POST',{events:[{...event,eventId:'invalid batch'},{...event,inputTokens:-1}]},device,400)
      const overview=await call('usage','GET')
      assert.equal(overview.totals.requestCount,1)
      assert.equal(overview.totals.totalTokens,11)
      assert.equal((await call('usage?host_kind=cloud','GET')).totals.requestCount,0)
      const inventory=await call('hosts/inventory','GET')
      assert.equal(inventory.hosts[0].hostId,report.id)
      assert.equal(inventory.hosts[0].owner,'admin')
      assert.equal((await call('hosts?all=true','GET')).hosts.length,1)
      model.check(await call('model-access','GET'))
      assert.ok(beat.modelConfig.apiKey===enrollment.modelConfig.apiKey,'Go must reuse the old model key')
      await call('hosts/heartbeat','POST',{...report,id:'wrong'},device,403)
      await call('hosts/heartbeat','POST',{...report,kind:'cloud'},owner,403)
      const who={name:'go-host-owner',username:'go-host-owner',password:'synthetic-password'}
      await call('users','POST',who)
      secondOwner=(await call('auth/login','POST',who)).access_token
      const ownerId=(await call('users','GET')).users.find(u=>u.name===who.name).id
      assert.equal((await call('users/'+ownerId+'/balance','GET')).totalUsd,0)
      const enrolled=await call('hosts/enroll','POST',second,secondOwner)
      secondDevice=enrolled.token
      model.check(enrolled.modelConfig)
      assert.equal(model.count(),2)
      await call('users/'+ownerId+'/recharge','POST',{amountUsd:-1},owner,400)
      assert.equal((await call('users/'+ownerId+'/recharge','POST',{amountUsd:2.5})).amountUsd,2.5)
      assert.equal((await call('users/'+ownerId+'/balance','GET')).availableUsd,2.5)
      await call('users/'+ownerId,'PATCH',{status:'disabled'})
      assert.equal(model.disabled(),1)
      await call('users/'+ownerId,'PATCH',{status:'active'})
      assert.equal(model.disabled(),0)
      const policy=await call('host-policy','PUT',{settings:{useEnterpriseModel:true}})
      assert.deepEqual(policy.settings,{useEnterpriseModel:true})
      const list=await call(host+'/commands','GET')
      assert.equal(list.commands[0].state,'running')
      assert.deepEqual(await ack('node-command'),{ok:true})
      assert.deepEqual(await ack('node-command'),{ok:false})
      const sent=await submit('go-command')
      assert.deepEqual(await submit('go-command'),sent)
      await submit('go-command','resume',409)
      await submit('after-rollback')
      await call(host+'/mailbox','PUT',{assigned:true})
      const denied=await call(host+'/access','PUT',{revoked:true})
      assert.equal(denied.allowed,false)
      await call('bootstrap','GET',undefined,device,401)
      await call(host+'/commands','POST',{id:'revoked',action:'pause'},owner,403)
      await call(host+'/access','PUT',{revoked:false})
      await call('bootstrap','GET',undefined,device)
      await submit('pending-for-node')
      await call(host,'DELETE',undefined,owner,409)
    },
    async rollback() {
      const overview=await call('usage','GET')
      assert.equal(overview.totals.requestCount,1)
      assert.equal(overview.totals.totalTokens,11)
      const finished=await call('agent-mail/messages/'+replyID+'/fail','POST',{...replyLease,error:'intentional'},device)
      assert.equal(finished.message.status,'failed')
      assert.equal(finished.message.error,'intentional')
      await call(msg,'DELETE')
      const inbox=await call('agent-mail/inbox','GET')
      assert.ok(!inbox.messages.some(m=>m.messageId===sentMail.message.messageId))
      console.log('PASS Agent Mail Node → Go → Node: old leases, idempotency, mailbox checks, replies, long poll and completion')
      const readBack=await call('hosts/heartbeat','POST',second,secondDevice)
      model.check(readBack.modelConfig)
      assert.deepEqual(readBack.policy.settings,{useEnterpriseModel:true})
      assert.equal(model.count(),2)
      const res=await call('hosts/heartbeat','POST',report,device)
      assert.equal(res.mailbox,true)
      assert.deepEqual(res.commands.map(c=>[c.id,c.action]),[['pending-for-node','pause']])
      assert.deepEqual(await ack('pending-for-node'),{ok:true})
      const {commands}=await call(host+'/commands','GET')
      assert.equal(commands.find(c=>c.id==='node-command').state,'succeeded')
      assert.deepEqual(commands.find(c=>c.id==='go-command').result,{error:'电脑已被撤销，请核查此前执行结果。'})
      console.log('PASS Host Node → Go → Node: device credential, command handoff, duplicate acknowledgement, revoke and mailbox')
    }
  }
}
