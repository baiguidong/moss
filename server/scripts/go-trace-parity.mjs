import assert from 'node:assert/strict'
import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

// The archive fixture has already seeded two historical session IDs in the same database.
export async function verifyTrace(dir,request,token,toGo,toNode) {
  const who = (await request('/api/v1/auth/introspect','POST',JSON.stringify({token}))).body
  const dirTrace = join(dir,'var','lib','profiles','users',who.sub,'traces')
  await mkdir(dirTrace,{recursive:true})
  const start = '2026-01-01T10:00:00.000Z'
  const body = preview => ({preview, sizeBytes:preview.length, truncated:false, contentType:'text'})
  const call = {id:'first', sessionId:'archived-one', startedAt:start, source:'anthropic', model:'fixture',
    durationMs:9, status:'ok', request:{ method:'POST', url:'https://example.test', headers:{}, body:body('q'.repeat(3200)) },
    response:{ status:200, headers:{}, body:body(JSON.stringify({usage:{input_tokens:3,output_tokens:7}})) }}
  const event = {id:'event',sessionId:'old-transcript',timestamp:start,phase:'response',severity:'info'}
  await writeFile(join(dirTrace,'archived-one.jsonl'), JSON.stringify(call)+'\n')
  await writeFile(join(dirTrace,'old-transcript.jsonl'),JSON.stringify({type:'event',event})+'\n')
  const transcript = join(dir,'archive-transcript.jsonl')
  await appendFile(transcript, JSON.stringify({type:'assistant',uuid:'ordered',parentUuid:'leaf',message:{id:'provider',content:[{type:'tool_use',name:'demo',input:{z:1,a:2}}],usage:{input_tokens:3,output_tokens:8}}})+'\n')
  const prefix = '/api/v1/sessions/archived-one/trace'
  const raw = (path,method='GET',body,auth=token)=>request(path,method,body&&JSON.stringify(body),auth)
  const ok = async(...args)=>{const r=await raw(...args);assert.equal(r.status,200,JSON.stringify(r));return r.body}
  const snapshot=await ok(prefix)
  assert.equal(snapshot.calls.length,1)
  assert.equal(snapshot.messages.at(-1).type,'tool_use')
  const listing=await ok('/api/v1/traces?q=archived&limit=1')
  const detail=await ok(prefix+'/calls/first')
  assert.equal(detail.call.request.body.preview.length,3200)
  const cursor=await ok(prefix+'/revision')
  const query='?sinceRevision='+cursor.revision+'&sinceRevisionToken='+cursor.revisionToken
  const member=(await raw('/api/v1/auth/login','POST',{username:'archive-user',password:'fixture-pass'})).body.access_token
  const settings=await ok('/api/v1/traces/settings','PUT',{enabled:true})
  await toGo()
  assert.deepEqual(await ok(prefix),snapshot)
  assert.deepEqual(await ok('/api/v1/traces?q=archived&limit=1'),{...listing,settings})
  assert.deepEqual(await ok(prefix+'/calls/first'),detail)
  assert.deepEqual(await ok('/api/v1/traces/settings'),settings)
  assert.equal((await ok(prefix+'/revision'+query)).changed,false)
  assert.equal((await raw(prefix,'GET',undefined,member)).status,403)
  assert.equal((await raw('/api/v1/sessions/archived-gone/trace')).status,404)
  assert.equal((await raw(prefix+'/calls/%2F')).status,400)
  assert.equal((await raw('/api/v1/traces?offset=-1')).status,400)
  await appendFile(transcript,JSON.stringify({type:'user',uuid:'new',message:{content:'new'}})+'\n')
  assert.equal((await ok(prefix+'/revision'+query)).reset,true)
  const more = {...call,id:'second',status:'error'}
  await appendFile(join(dirTrace,'archived-one.jsonl'),JSON.stringify({type:'call',record:more})+'\n')
  assert.equal((await ok(prefix)).summary.failedCalls,1)
  await ok('/api/v1/traces/settings','PUT',{enabled:false})
  const saved=await readFile(transcript,'utf8')
  assert.deepEqual(await ok(prefix,'DELETE'),{sessionId:'archived-one',deleted:true})
  await toNode()
  assert.equal((await ok(prefix)).calls.length,0)
  assert.equal((await ok(prefix,'DELETE')).deleted,false)
  assert.equal((await ok('/api/v1/traces/settings')).enabled,false)
  assert.equal(await readFile(transcript,'utf8'),saved)
  console.log('PASS historical traces: Node index cursor and message hash, replay, event, preview, authorization, append, deletion and rollback')
}
