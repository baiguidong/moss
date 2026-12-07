// Run inside the isolated Silo test network, after seeding data/test with revision v1.
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { setTimeout as delay } from 'node:timers/promises'

const [reference,binary] = process.argv.slice(2)
const dir=await mkdtemp('/tmp/moss-store-parity-')
const env={HOME:dir,MOSS_SERVER_HOME:dir,PATH:process.env.PATH,MOSS_HIDE_BOOTSTRAP_SECRETS:'1'}
const mysql = !!process.env.MOSS_PARITY_MYSQL_HOST
if (mysql) Object.assign(env,{MOSS_DB_USER:"parity", MOSS_DB_PASSWORD:process.env.MOSS_DB_PASSWORD})
const config={database:mysql?{driver:"mysql",host:process.env.MOSS_PARITY_MYSQL_HOST,database:"parity"}:undefined,server:{host:'127.0.0.1',port:43983},bootstrapAdmin:{password:'synthetic'},cloudStorage:{enabled:true,endpoint:'http://silo:9000'}}
const runtimes=[[process.execPath,reference],[binary]]
function cli(runtime,action,wantStatus=0,input) {
  const [cmd,...args]=runtime
  const r=spawnSync(cmd,[...args,'cloud-storage',action],{env,input,encoding:'utf8',timeout:60000})
  assert.equal(r.status,wantStatus,action+' '+r.stderr)
  return wantStatus===0?r.stdout:r.stderr
}
let db,child,done
try {
  await writeFile(join(dir,'server.json'),JSON.stringify(config))
  child=spawn(process.execPath,[reference],{env,stdio:'ignore'})
  done=once(child,'exit')
  for(let i=0;i<100;i++){
    if(child.exitCode!==null) throw Error('Reference exited during fixture setup')
    if(await fetch('http://127.0.0.1:43983/readyz').then(r=>r.ok,()=>false))break
    await delay(100)
  }
  assert.ok((await fetch('http://127.0.0.1:43983/readyz')).ok)
  cli(runtimes[0],'set-credentials',0,JSON.stringify({accessKeyId:'test-moss-service',secretAccessKey:'test-moss-service-secret-only'}))
  assert.match(cli(runtimes[1],'verify-target',1),/Run probe successfully/)
  assert.match(cli(runtimes[1],'probe'),/probe passed/)
  assert.equal(cli(runtimes[1],'verify-target',1).includes('Verified 0'),false)
  child.kill()
  await done
  child=undefined
  if (!mysql) {
    db=new DatabaseSync(join(dir,'moss-server.db'))
    db.exec("INSERT INTO cloud_files(id,orgId,ownerUserId,parentId,name,kind,size,revision,objectKey,state,createdAt,updatedAt) VALUES('test','org','user','root','test','file',5,'v1','data/test','ready',1,1)")
    for(const runtime of runtimes) {
      assert.match(cli(runtime,'verify-target'),/Verified 1 objects/)
      assert.equal(db.prepare("SELECT value FROM cloud_settings WHERE key='target'").get().value,JSON.stringify(['http://silo:9000','us-east-1','moss-cloud-storage']))
      db.exec("UPDATE cloud_files SET revision='wrong'; UPDATE cloud_settings SET value='old-target'")
      assert.match(cli(runtime,'verify-target',1),/missing or mismatched object/)
      assert.equal(db.prepare("SELECT value FROM cloud_settings WHERE key='target'").get().value,'old-target')
      db.exec("UPDATE cloud_files SET revision='v1'; INSERT INTO cloud_uploads(id,orgId,ownerUserId,fileId,requestKey,signature,size,partSize,state,expiresAt) VALUES('u','org','user','test','k','s',5,5,'uploading',1)")
      assert.match(cli(runtime,'verify-target',1),/pending uploads/)
      db.exec("DELETE FROM cloud_uploads")
      assert.match(cli(runtime,'probe'),/probe passed/)
    }
    cli(runtimes[1],'verify-target')
  }
  const base='http://127.0.0.1:43983'
  async function start(runtime){
    child=spawn(runtime[0],runtime.slice(1),{env,stdio:'ignore'})
    done=once(child,'exit')
    for(let i=0;i<100;i++){
      if(child.exitCode!==null)throw Error('Storage server exited')
      if(await fetch(base+'/readyz').then(r=>r.ok,()=>false))return
      await delay(100)
    }
    throw Error('Storage server did not become ready')
  }
  async function stop(){child.kill();await done;child=undefined}
  await start(runtimes[0])
  const login=await fetch(base+'/api/v1/auth/login',{method:'POST',body:JSON.stringify({username:'admin',password:'synthetic'})})
  assert.equal(login.status,200)
  const {access_token}=await login.json()
  const auth={authorization:'Bearer '+access_token}
  async function api(method,path,body,status=200){
    const res=await fetch(base+'/api/v1/cloud-storage/'+path,{method,headers:auth,body:body===undefined?undefined:JSON.stringify(body)})
    const output=await res.json()
    assert.equal(res.status,status,method+' '+path+' '+JSON.stringify(output.error))
    return output
  }
  const upload=await api('POST','uploads',{name:'handover.txt',size:5,requestKey:'handover'})
  const empty=await api('POST','uploads',{name:'empty.txt',size:0,requestKey:'empty'})
  const originalEmpty=await api('POST','uploads/'+empty.id+'/complete',{})
  const oldShare=await api('POST','shares',{fileId:originalEmpty.id,requestKey:'old-share',expiresAt:null},201)
  await stop()
  await start(runtimes[1])
  assert.equal((await api('GET','status')).state,'ready')
  assert.equal((await api('GET','uploads?requestKey=handover')).id,upload.id)
  await api('POST','uploads/'+upload.id+'/complete',{},409)
  const part=await fetch(base+'/api/v1/cloud-storage/uploads/'+upload.id+'/parts/1',{method:'PUT',headers:auth,body:'hello'})
  assert.equal(part.status,200,await part.text())
  const file=await api('POST','uploads/'+upload.id+'/complete',{})
  assert.equal(file.id,upload.fileId)
  assert.deepEqual(await api('POST','uploads/'+upload.id+'/complete',{}),file)
  const shares=await api('GET','shares')
  assert.deepEqual(shares.shares[0],oldShare)
  const shareURL=new URL(oldShare.url,base)
  const locked=await fetch(shareURL)
  assert.equal(locked.status,200)
  assert.match(await locked.text(),/输入分享码/)
  const verify=code=>fetch(shareURL+'/verify',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({accessCode:code})})
  assert.equal((await verify('xxxx')).status,403)
  const accepted=await verify(oldShare.accessCode)
  assert.equal(accepted.status,200)
  const cookie=accepted.headers.get('set-cookie').split(';')[0]
  const download=await fetch(shareURL+'/download',{headers:{cookie}})
  assert.equal(download.headers.get('content-type'),'application/octet-stream')
  assert.equal(await download.text(),'')
  const newShare=await api('POST','shares',{fileId:file.id,requestKey:'new-share',accessCode:null,expiresAt:null},201)
  const repeated=await api('POST','shares',{fileId:file.id,requestKey:'new-share',accessCode:null,expiresAt:null},201)
  assert.deepEqual(repeated,newShare)
  assert.equal(await (await fetch(new URL(newShare.url,base))).text(),'hello')
  const folder=await api('POST','folders',{name:'nested'},201)
  await api('PATCH','files/'+folder.id,{parentId:folder.id},409)
  await api('PATCH','files/'+file.id,{name:'renamed.txt',parentId:folder.id})
  await api('DELETE','files/'+folder.id,undefined,409)
  await api('POST','uploads/'+empty.id+'/complete',{})
  const pending=await api('POST','uploads',{name:'pending',size:7,requestKey:'pending'})
  assert.equal((await api('GET','quota')).reservedBytes,7)
  // Leave a public download backpressured while its grant is revoked. A full
  // successful response after revocation would expose the rest of the file.
  const largeSize=24*1024*1024
  const large=await api('POST','uploads',{name:'stream.bin',size:largeSize,requestKey:'stream'})
  let num=0
  for(let off=0;off<largeSize;off+=large.partSize){
    const res=await fetch(base+'/api/v1/cloud-storage/uploads/'+large.id+'/parts/'+(++num),{
      method:'PUT',headers:auth,body:Buffer.alloc(Math.min(large.partSize,largeSize-off),1)})
    assert.equal(res.status,200,await res.text())
  }
  const streamed=await api('POST','uploads/'+large.id+'/complete',{})
  const grant=await api('POST','shares',{fileId:streamed.id,requestKey:'stream-share',accessCode:null,expiresAt:null},201)
  const ongoing=await fetch(new URL(grant.url,base))
  assert.equal(ongoing.status,200)
  await api('DELETE','shares/'+grant.id)
  await delay(3500)
  await assert.rejects(ongoing.arrayBuffer())
  await api('DELETE','files/'+streamed.id)
  console.log('PASS revoking a public share interrupts its in-flight download')
  if(db){
    const stale=await api('POST','uploads',{name:'stale.bin',size:1,requestKey:'cleanup-fault'})
    // Emulate a process exit between the durable cancellation intent and S3 abort.
    db.prepare("UPDATE cloud_uploads SET state='cancelling' WHERE id=?").run(stale.id)
    for(let i=0;i<75;i++){
      if(db.prepare("SELECT state FROM cloud_uploads WHERE id=?").get(stale.id)?.state==='cancelled') break
      await delay(1000)
    }
    assert.equal(db.prepare("SELECT state FROM cloud_uploads WHERE id=?").get(stale.id)?.state,'cancelled')
    assert.equal((await api('GET','quota')).reservedBytes,7)
    console.log('PASS restored cancellation intent is reconciled and quota released')
  }
  const range=await fetch(base+'/api/v1/cloud-storage/files/'+file.id+'/content',{headers:{...auth,range:'bytes=1-3'}})
  assert.equal(range.status,206)
  assert.equal(await range.text(),'ell')
  await stop()
  await start(runtimes[0])
  const restoredShare=(await api('GET','shares')).shares.find(s=>s.id===newShare.id)
  assert.equal(restoredShare.url,newShare.url)
  assert.equal(await (await fetch(new URL(newShare.url,base))).text(),'hello')
  await api('DELETE','shares/'+newShare.id)
  assert.equal((await fetch(new URL(newShare.url,base))).status,410)
  const listing=await api('GET','files?parentId='+folder.id)
  assert.equal(listing.files[0].name,'renamed.txt')
  await api('DELETE','uploads/'+pending.id)
  const content=await fetch(base+'/api/v1/cloud-storage/files/'+file.id+'/content',{headers:auth})
  assert.equal(await content.text(),'hello')
  await api('DELETE','files/'+file.id)
  await api('DELETE','files/'+folder.id)
  console.log('PASS sharing: Node encrypted access code → Go verification and cookie → Node reads and revokes Go-created share')
  console.log('PASS Silo + '+(mysql?'MySQL':'SQLite')+' HTTP Node → Go → Node: unfinished uploads, range GET, folder moves, quota reservation, cancel and delete')
  if (!mysql) console.log('PASS Silo: both CLIs validated multipart readback, owner lock, existing object, revision mismatch, pending upload and target metadata')
} finally {
  if(child){child.kill();await done}
  db?.close()
  await rm(dir,{recursive:true,force:true})
}
