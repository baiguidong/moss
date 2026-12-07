import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, rm, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

export async function workerFixture(binary,env) {
  // Unix-domain paths must also fit Darwin's 104-byte sockaddr_un.
  const state = await mkdtemp('/tmp/moss-worker-parity-')
  const socket = join(state,'control.sock')
  const origin = 'https://gateway.example.test'
  const child = spawn(binary,[],{stdio:'ignore',env:{...env,
    MOSS_CLOUD_STATE:state,MOSS_WEB_HOST:'127.0.0.1',MOSS_WEB_PORT:'0',MOSS_WEB_ORIGIN:origin,
    MOSS_WEB_AUTH_SERVER:'http://127.0.0.1',MOSS_WEB_IMAGE:'parity',MOSS_LOCAL_WORKER_ENABLED:'0',
    MOSS_WORKER_CONTROL_CERT:join(state,'worker-client.crt'),MOSS_WORKER_ADMIN_SOCKET:socket,
  }})
  const done = once(child,'exit')
  async function close() {
    child.kill()
    try { await done } finally { await rm(state,{recursive:true,force:true}) }
  }
  try {
    for(let i=0;i<100;i++) {
      if (child.exitCode!==null) throw new Error('Test Web Gateway exited')
      if ((await stat(socket).catch(()=>null))?.isSocket()) break
      await delay(50)
    }
    assert.ok((await stat(socket)).isSocket())
  } catch(error) { await close(); throw error }
  env.MOSS_WORKER_ADMIN_SOCKET=socket
  return {close,async verify(request,token) {
    const path='/api/v1/admin/cloud-workers'
    const call=(method,path,body)=>request(path,method,body && JSON.stringify(body),token)
    const list=await call('GET',path)
    assert.equal(list.status,200)
    assert.deepEqual(list.body,[])
    const update=await call('PATCH',path,{id:'absent',capacity:1,accepting:true})
    assert.equal(update.status,409)
    assert.equal(update.body.error,'unknown Worker')
    const ticket=await call('POST',path+'/tickets')
    assert.equal(ticket.status,201)
    assert.equal(ticket.cache,'no-store')
    assert.ok(ticket.body.expires>Date.now())
    const invitation=JSON.parse(Buffer.from(ticket.body.ticket,'base64url'))
    assert.equal(invitation.origin,origin)
    assert.match(invitation.ca,/BEGIN CERTIFICATE/)
    assert.ok(invitation.secret.length>=32)
  }}
}
