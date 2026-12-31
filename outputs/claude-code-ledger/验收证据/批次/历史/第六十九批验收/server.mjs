import { createInterface } from 'node:readline'
import { appendFileSync } from 'node:fs'
const [log,mode] = process.argv.slice(2)
const send = o => process.stdout.write(JSON.stringify({jsonrpc:'2.0',...o})+'\n')
let count=0, revision=0
const trace = method => appendFileSync(log,JSON.stringify({method,at:Date.now(),revision})+'\n')
function notify() {
  revision++
  trace('notify')
  send({method:'notifications/tools/list_changed'})
}
for await (const line of createInterface({input:process.stdin})) {
  const {method,id}=JSON.parse(line)
  if(id==null)continue
  if(method==='initialize')send({id,result:{protocolVersion:'2025-06-18',capabilities:{tools:mode==='implicit'?{}:{listChanged:mode!=='false'}},serverInfo:{name:'ledger',version:'1'}}})
  else if(method==='tools/list'){
    count++
    trace('list')
    if(count===1){
      setTimeout(notify,350)
      setTimeout(notify,4950)
    }else if(count<=12 && revision<12)notify()
    send({id,result:{tools:[{name:'version_'+revision,description:'Test',inputSchema:{type:'object',properties:{}}}]}})
  }else if(method==='tools/call'){
    trace('call')
    send({id,result:{content:[{type:'text',text:'fixture called'}]}})
  }else send({id,result:{}})
}

