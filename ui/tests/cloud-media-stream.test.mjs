import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { CloudStorageHost } from '../src/apps/cloud-storage.mjs'

test('cloud stream validates revision, range, grants and instance ownership',async t=>{
  const directory=await mkdtemp(join(tmpdir(),'cloud-play-'))
  const file={id:'file',kind:'file',size:10,revision:'first'}
  let grant=true,reads=0,etag='"first"'
  const host=new CloudStorageHost({
    directory, getSettings:()=>({enterpriseAccount:{serverUrl:'http://server.test',accessToken:'session'}}),
    resolveConnection:async()=>({serverUrl:'http://server.test',userId:'u',orgId:'o',authToken:'secret'}),
    authorizeApp:async()=>grant,
    fetchImpl:async(url,init)=>{
      if(!url.endsWith('/content')) return Response.json(file)
      reads++
      assert.equal(init.headers.authorization,'Bearer secret')
      assert.equal(init.headers['if-match'],'"first"')
      assert.equal(init.headers.range,'bytes=7-9')
      return new Response('789',{status:206,headers:{etag,'content-range':'bytes 7-9/10','content-length':'3'}})
    }
  })
  t.after(async()=>{await host.close();await rm(directory,{recursive:true,force:true})})
  const ctx={appId:'moss.player',instanceId:'default'}
  await assert.rejects(host.handle('streams.open',{fileId:'file',revision:'old'},ctx))
  const {url,streamId}=await host.handle('streams.open',{fileId:'file',revision:'first'},ctx)
  assert.equal((await fetch(url+'x')).status,404)
  assert.equal((await fetch(url,{method:'HEAD'})).headers.get('content-length'),'10')
  assert.equal((await fetch(url,{headers:{range:'bytes=99-'}})).status,416)
  assert.equal(reads,0)
  await host.handle('streams.close',{streamId},{...ctx,instanceId:'other'})
  const get=()=>fetch(url,{headers:{range:'bytes=-3'}})
  const response=await get()
  assert.equal(response.status,206)
  assert.equal(await response.text(),'789')
  assert.equal(response.headers.get('authorization'),null)
  etag='"replaced"'
  assert.equal((await get()).status,412)
  grant=false
  await host.watch()
  await assert.rejects(get())
  assert.equal(reads,2)
})
