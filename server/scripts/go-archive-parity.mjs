import assert from 'node:assert/strict'
import { mkdir, writeFile, utimes, readFile, access } from 'node:fs/promises'
import { join } from 'node:path'

export async function verifyArchives(dir, request, token, toGo, toNode) {
  const admin = (await request('/api/v1/auth/introspect','POST',JSON.stringify({token}))).body
  const call = async (path, auth=token) => request('/api/v1/'+path,'GET',undefined,auth)
  const makeUser = await request('/api/v1/users','POST',JSON.stringify({name:'archive-user',password:'fixture-pass'}),token)
  assert.equal(makeUser.status,200)
  const login = await request('/api/v1/auth/login','POST',JSON.stringify({username:'archive-user',password:'fixture-pass'}))
  assert.equal(login.status,200)
  const profile = join(dir,'archive-profile')
  const transcript = join(dir,'archive-transcript.jsonl')
  const transcriptRows = [
    {type:'custom-title',sessionId:'old-transcript',customTitle:'Archived chat'},
    {type:'assistant',sessionId:'old-transcript',uuid:'leaf',message:{content:'reply'}},
    {type:'user',isSidechain:true},{type:'summary',leafUuid:'leaf',summary:'Historical summary'},
  ]
  await writeFile(transcript,transcriptRows.map(x=>JSON.stringify(x)).join('\n')+'\n{\n')
  await mkdir(join(profile,'teams','test-team'),{recursive:true})
  await writeFile(join(profile,'teams','test-team','config.json'),JSON.stringify({leadSessionId:'old-transcript',createdAt:1}))
  await mkdir(join(profile,'tasks','test-team'),{recursive:true})
  for(const task of [{id:'10',subject:'Later'},{id:'3',subject:'Earlier',blockedBy:['2']},{id:'2',subject:'Hidden',metadata:{_internal:true}}]){
    await writeFile(join(profile,'tasks','test-team',task.id+'.json'),JSON.stringify(task))
  }
  const sql = 'INSERT INTO sessions(session_id,transcript_session_id,org_id,user_id,role,scopes_json,cwd,profile_dir,workspace_dir,transcript_dir,status,desired_state,transcript_path,advanced_settings_json,auto_memory_json,session_memory_json,created_at,last_active_at,deleted_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)'
  let execute,close
  if(process.env.MOSS_PARITY_MYSQL_HOST){
    const {default:mysql}=await import(process.env.MOSS_PARITY_MYSQL_MODULE || 'mysql2/promise')
    const db=await mysql.createConnection({host:process.env.MOSS_PARITY_MYSQL_HOST,user:'parity',password:process.env.MOSS_PARITY_MYSQL_PASSWORD,database:'parity'})
    execute=(q,args)=>db.execute(q,args)
    close=()=>db.end()
  }else{
    const {DatabaseSync}=await import('node:sqlite')
    const db=new DatabaseSync(join(dir,'moss-server.db'))
    execute=(q,args)=>db.prepare(q).run(...args)
    close=()=>db.close()
  }
  try{
    for(const [id,deleted] of [['archived-one',null],['archived-gone',3]]){
      await execute(sql,[id,'old-transcript',admin.org_id,admin.sub,'admin','["sessions:list"]','/project',profile,'/work',dir,'terminated','stopped',transcript,
        '{"moss_tool_result_budget_chars":37}','{"enabled":true}','{"compactMinTokens":60000}',1,2,deleted])
    }
    await execute('INSERT INTO cron_session_links(session_id,task_id,source_session_id) VALUES(?,?,?)',['archived-one','task-id','source-id'])
  }finally{await close()}
  const memory = join(dir,'var','lib','profiles','users',admin.sub,'memory')
  const summary = join(dir,'old-transcript','session-memory')
  await mkdir(memory,{recursive:true})
  await mkdir(summary,{recursive:true})
  const memoryFiles=[[join(memory,'MEMORY.md'),'# Index\n[Topic](topic.md)'],[join(memory,'topic.md'),'---\nname: Topic\ntype: project\n---\n# heading'],[join(summary,'summary.md'),'previous session']]
  for (const [path,content] of memoryFiles) {
    await writeFile(path,content)
    await utimes(path,1234567890,1234567890)
  }
  async function observe(){
    return Promise.all([call('archives/sessions'),call('archives/sessions/archived-one'),call('archives/sessions/archived-one/tasks'),
      call('archives/sessions/archived-gone'),call('archives/sessions/archived-one',login.body.access_token),call('users/'+admin.sub+'/sessions'),
      call('profile/memory'),call('profile/memory/read?file=topic.md'),call('profile/memory/read?file=absent.md'),
      call('profile/memory/read?file=topic.md',login.body.access_token)])
  }
  // Two small deterministic ZIPs exercise the desktop's binary upload protocol.
  const putSkills = data => request('/api/v1/profile/skills','PUT',Buffer.from(data,'base64'),token)
  const oldZip = 'UEsDBBQAAAAAAAAAIQDl1F0/AwAAAAMAAAANAAAAZGVtby9TS0lMTC5tZG9sZFBLAwQUAAAAAAAAACEAokqIIQUAAAAFAAAADgAAAGRlbW8vc3RhbGUudHh0c3RhbGVQSwECFAMUAAAAAAAAACEA5dRdPwMAAAADAAAADQAAAAAAAAAAAAAAgAEAAAAAZGVtby9TS0lMTC5tZFBLAQIUAxQAAAAAAAAAIQCiSoghBQAAAAUAAAAOAAAAAAAAAAAAAACAAS4AAABkZW1vL3N0YWxlLnR4dFBLBQYAAAAAAgACAHcAAABfAAAAAAA='
  const newZip = 'UEsDBBQAAAAAAAAAIQBFRONrAwAAAAMAAAANAAAAZGVtby9TS0lMTC5tZG5ld1BLAQIUAxQAAAAAAAAAIQBFRONrAwAAAAMAAAANAAAAAAAAAAAAAACAAQAAAABkZW1vL1NLSUxMLm1kUEsFBgAAAAABAAEAOwAAAC4AAAAAAA=='
  const skillRoot = join(dir,'var','lib','profiles','users',admin.sub,'skills')
  const installed = await putSkills(oldZip)
  assert.equal(installed.body.fileCount,2)
  await writeFile(join(skillRoot,'manual.txt'),'keep')
  const expected=await observe()
  assert.deepEqual(expected.map(x=>x.status),[200,200,200,404,403,200,200,200,404,404])
  assert.equal(expected[1].body.context.transcript.parseErrorCount,1)
  assert.deepEqual(expected[2].body.tasks.map(x=>x.id),['3','10'])
  assert.equal(expected[1].body.session.sessionKind,'cron')
  assert.ok(expected[6].body.global.files.find(f=>f.path==='topic.md').indexed)
  assert.equal(expected[6].body.sessions[0].exists,true)
  await toGo()
  assert.deepEqual(await observe(),expected)
  assert.equal((await putSkills(oldZip)).body.unchanged,true)
  const updated = await putSkills(newZip)
  assert.equal(updated.body.fileCount,1)
  assert.equal(await readFile(join(skillRoot,'demo','SKILL.md'),'utf8'),'new')
  assert.equal(await readFile(join(skillRoot,'manual.txt'),'utf8'),'keep')
  await assert.rejects(access(join(skillRoot,'demo','stale.txt')),{code:'ENOENT'})
  assert.equal((await putSkills('Y29ycnVwdA==')).status,400)
  await toNode()
  assert.equal((await putSkills(newZip)).body.unchanged,true)
  console.log('PASS profile memory, session summaries, skill archives and cross-version manifest')
  console.log('PASS historical sessions and tasks: Node/Go records, cron, normalized settings, transcript, deleted sessions and scope denial')
}
