import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { createServer } from 'node:http'

// Isolated upstream, including persistent account and token state across restarts.
export async function modelFixture(env) {
  const adminKey=randomBytes(24).toString('hex')
  const accounts=new Map()
  const requests=[]
  const server=createServer(async (req,res)=>{
    try {
      const path=new URL(req.url,'http://localhost').pathname
      const key=(req.headers.authorization || '').replace(/^Bearer /,'')
      let raw=''
      for await(const chunk of req) raw+=chunk
      const body=raw?JSON.parse(raw):{}
      let result
      requests.push([req.method,path])
      if(path==='/api/user/search') {
        assert.equal(key,adminKey)
        result={data:{items:[],total:0}}
      } else if(path==='/api/user/' && req.method==='POST') {
        assert.equal(key,adminKey)
        assert.ok(!accounts.has(body.username))
        const account={id:accounts.size+1,password:body.password,apiKey:randomBytes(24).toString('hex'),userKey:randomBytes(24).toString('hex')}
        accounts.set(body.username,account)
        result={data:{id:account.id}}
      } else if(path==='/api/user/login') {
        const account=accounts.get(body.username)
        assert.ok(account && body.password===account.password)
        result={data:{access_token:account.userKey,user:{id:account.id}}}
      } else if(path==='/api/user/' && req.method==='PUT') {
        assert.equal(key,adminKey)
        assert.match(body.remark,/^moss:/)
        result={success:true}
      } else if(path==='/api/user/manage') {
        assert.equal(key,adminKey)
        const account=[...accounts.values()].find(a=>a.id===body.id)
        assert.ok(account)
        if(body.action==='add_quota'){assert.equal(body.mode,'add');account.quota=(account.quota || 0)+body.value}
        else {assert.ok(['enable','disable'].includes(body.action));account.disabled=body.action==='disable'}
        result={success:true}
      } else {
        const account=[...accounts.values()].find(a=>[a.apiKey,a.userKey].includes(key))
        assert.ok(account)
        if(path==='/api/token/' && req.method==='POST'){
          assert.equal(key,account.userKey)
          account.tokenName=body.name
          result={success:true}
        } else if(path==='/api/token/'){
          result={data:{items:[{id:account.id,name:account.tokenName}]}}
        } else if(path==='/api/token/'+account.id+'/key'){
          assert.equal(key,account.userKey)
          result={data:{key:account.apiKey}}
        } else if(path==='/api/usage/token/') {
          result={data:{user_quota:{total_used:0,total_available:account.quota || 0}}}
        } else if(path==='/v1/models') {
          assert.equal(key,account.apiKey)
          result={data:[{id:'model-one'},{id:'model-two'}]}
        } else if(path==='/api/token/'+account.id){
          result={data:{id:account.id,model_limits_enabled:false,model_limits:''}}
        } else throw new Error('Unexpected model API path '+path)
      }
      res.setHeader('content-type','application/json')
      res.end(JSON.stringify(result))
    } catch {
      res.writeHead(500);res.end('Invalid upstream request')
    }
  })
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  env.MOSS_NEW_API_BASE_URL='http://127.0.0.1:'+server.address().port
  env.MOSS_NEW_API_PUBLIC_BASE_URL='https://model.example.test'
  env.MOSS_NEW_API_ENABLED='1'
  env.MOSS_NEW_API_API_KEY=adminKey
  return {
    check(config) {
      assert.ok([...accounts.values()].some(a=>a.apiKey===config.apiKey),'model key belongs to the enrolled account')
      assert.deepEqual({...config,apiKey:undefined},{url:env.MOSS_NEW_API_PUBLIC_BASE_URL,apiKey:undefined,model:'model-one',fastModel:'model-one',availableModels:['model-one','model-two'],expiresAt:0})
    },
    count(){return accounts.size},
    disabled(){return [...accounts.values()].filter(a=>a.disabled).length},
    async close(){server.closeAllConnections();await new Promise(resolve=>server.close(resolve))}
  }
}
