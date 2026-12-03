// Run only against the dedicated demo installation with its two fixture employees.
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'

const base = 'http://127.0.0.1:43241'
const accounts = JSON.parse(await readFile(process.argv[2], 'utf8'))
async function api(path, token, data) {
  const res = await fetch(base + '/api/v1/' + path, {
    method: data ? 'POST' : 'GET',
    headers: { 'content-type': 'application/json', ...(token ? {authorization:'Bearer '+token} : {}) },
    body: data && JSON.stringify(data),
  })
  assert.equal(res.status,200,path)
  return res.json()
}
const login = (username,password) => api('auth/login',null,{username,password})
const admin = await login('demo-admin',accounts.admin)
const users = await Promise.all(['a','b'].map(k => login('demo-member-'+k,accounts[k])))
const path = 'admin/server-apps'
let app = (await api(path,admin.access_token)).apps.find(r=>r.id==='moss.knowledge')
if (!app) {
  const { instanceId } = await api(path+'/install',admin.access_token,{id:'moss.knowledge',version:'1.0.0'})
  await api(path+'/'+instanceId+'/configure',admin.access_token,{key:accounts.knowledgeKey})
  await api(path+'/'+instanceId+'/publish',admin.access_token,{})
  app = (await api(path,admin.access_token)).apps.find(r=>r.instanceId===instanceId)
}
assert.equal(app.state,'published')
const rules = users.map((user,i)=>({org:user.organization.id,employee:user.user.id,instance:app.instanceId,datasets:[i?'dataset-b':'dataset-a']}))
function grants(rules) {
  execFileSync('ssh',['root@10.0.1.181','cd /data/moss-server-app-demo/knowledge-policy && umask 077 && f=$(mktemp ./grants.XXXXXX) && cat > "$f" && mv "$f" grants.json'], {input:JSON.stringify(rules)})
}
const clients = []
try {
  grants(rules)
  for(const user of users) {
    const catalog = await api('server-apps',user.access_token)
    assert.ok(catalog.apps.some(item=>item.instanceId===app.instanceId))
    const binding=await api('server-app-bindings',user.access_token,{sessionId:'knowledge-acceptance',instanceId:app.instanceId,generation:app.generation})
    const client = new Client({name:'moss-knowledge-acceptance',version:'1'})
    clients.push(client)
    await client.connect(new StreamableHTTPClientTransport(new URL(binding.path,base),{requestInit:{headers:{authorization:'Bearer '+binding.token}}}))
  }
  const search=client=>client.callTool({name:'search_knowledge',arguments:{question:'制度'}})
  const read=(client,citation)=>client.callTool({name:'read_citation',arguments:citation})
  const citations=[]
  for(const [i,client] of clients.entries()){
    const result=await search(client)
    assert.equal(result.structuredContent.hits.length,1)
    const row=result.structuredContent.hits[0]
    assert.equal(row.citation.dataset,rules[i].datasets[0])
    assert.equal((await read(client,row.citation)).structuredContent.text,row.text)
    citations.push(row.citation)
  }
  assert.ok((await read(clients[1],citations[0])).isError)
  grants([rules[1],{...rules[0],org:'different-tenant'},{...rules[0],instance:'different-instance'}])
  assert.deepEqual((await search(clients[0])).structuredContent.hits,[])
  assert.ok((await read(clients[0],citations[0])).isError)
  assert.ok(!(await read(clients[1],citations[1])).isError)
  const {events}=await api(path+'/audit',admin.access_token)
  assert.ok(events.some(e=>e.instance_id===app.instanceId && e.operation==='tools/call/read_citation' && e.outcome==='error'))
  console.log('PASS signed knowledge app, two employees and datasets, search scope, citation recheck, live revocation, tenant and instance boundaries, audit')
} finally {
  grants(rules)
  await Promise.all(clients.map(c=>c.close()))
}
