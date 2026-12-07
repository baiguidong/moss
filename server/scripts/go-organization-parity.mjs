import assert from 'node:assert/strict'

// Replay the same mutations against each implementation and compare returned records.
// Only generated identifiers and timestamps may differ.
export async function organizationChanges(request, token) {
  const results = []
  const ids = new Map()
  function normalize(value, key) {
    if (Array.isArray(value)) return value.map(item => normalize(item))
    if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k,v]) => [k,normalize(v,k)]))
    if (value !== null && ['createdAt','updatedAt','passwordUpdatedAt','lastLoginAt'].includes(key)) {
      assert.ok(Number.isSafeInteger(value) && value > 0)
      return '<timestamp>'
    }
    return ids.get(value) ?? value
  }
  async function call(method, path, body, status, label, actor = token) {
    const result = await request('/api/v1/'+path,method,JSON.stringify(body),actor)
    assert.equal(result.status,status,method+' '+path+' '+JSON.stringify(result.body.error))
    if (label) {
      const record = Object.values(result.body)[0]
      assert.match(record.id,/^[0-9a-f-]{36}$/)
      ids.set(record.id,label)
    }
    results.push(normalize(result))
    return result.body
  }
  const roles = (await request('/api/v1/roles','GET',undefined,token)).body.roles
  const admin = roles.find(role => role.systemKey === 'admin')
  await call('PATCH','roles/'+admin.id,{description:'test'},409)
  await call('POST','roles',{name:'r',permissions:['admin:roles']},400)
  const {role} = await call('POST','roles',{name:' test role ',permissions:['ragflow:manage','ragflow:manage']},200,'role')
  await call('POST','roles',{name:role.name},409)
  await call('PATCH','roles/'+role.id,{permissions:['invalid']},400)
  await call('PATCH','roles/'+role.id,{description:' updated ',permissions:[]},200)
  await call('DELETE','roles/'+role.id,undefined,200)
  await call('DELETE','roles/'+role.id,undefined,404)
  const {department:parent} = await call('POST','departments',{name:' parent '},200,'parent')
  const {department:child} = await call('POST','departments',{name:'child',parent_id:parent.id},200,'child')
  await call('POST','departments',{name:'child',parent_id:parent.id},409)
  await call('PATCH','departments/'+parent.id,{parent_id:child.id},400)
  await call('PATCH','departments/'+child.id,{parent_id:child.id},400)
  await call('DELETE','departments/'+parent.id,undefined,409)
  const adminUser = (await request('/api/v1/users','GET',undefined,token)).body.users.find(u => u.role==='admin')
  const regular = roles.find(role => role.systemKey === 'user')
  await call('PATCH','users/'+adminUser.id,{status:'disabled'},409)
  await call('DELETE','users/'+adminUser.id,undefined,409)
  const password='disposable-password'
  const {user:manager}=await call('POST','users',{name:'dept manager',role:'dept_admin',department_id:parent.id,password},200,'manager')
  const {user:outsider}=await call('POST','users',{name:'other employee',password},200,'outsider')
  async function login(name, password) {
    const res = await request('/api/v1/auth/login','POST',JSON.stringify({username:name,password}))
    assert.equal(res.status,200)
    return res.body.access_token
  }
  const managerToken=await login(manager.name,password)
  const outsiderToken=await login(outsider.name,password)
  await call('POST','users',{name:'forbidden',password},403,undefined,outsiderToken)
  await call('POST','roles',{name:'forbidden'},403,undefined,managerToken)
  await call('POST','users',{name:'forbidden',password,role:'admin',department_id:child.id},403,undefined,managerToken)
  await call('PATCH','users/'+outsider.id,{name:'forbidden'},403,undefined,managerToken)
  const {user:employee}=await call('POST','users',{name:'employee',department_id:child.id,password},200,'employee',managerToken)
  await call('DELETE','departments/'+child.id,undefined,409)
  await call('PATCH','users/'+employee.id,{department_id:null},403,undefined,managerToken)
  await call('PATCH','users/'+employee.id,{name:' updated employee '},200,undefined,managerToken)
  await call('POST','users/'+employee.id+'/password',{password:'changed'},200,undefined,managerToken)
  const employeeToken=await login('updated employee','changed')
  await call('PATCH','users/'+employee.id+'/token-limit',{tokenLimit:'1234'},200)
  await call('PATCH','departments/'+parent.id+'/token-limit',{tokenLimit:12345},200)
  await call('GET','users',undefined,200,undefined,managerToken)
  await call('GET','departments',undefined,200,undefined,managerToken)
  await call('PUT','users/'+manager.id+'/roles',{role_ids:[regular.id]},200)
  await call('DELETE','users/'+employee.id,undefined,403,undefined,managerToken)
  await call('DELETE','users/'+employee.id,undefined,200)
  await call('GET','directory',undefined,401,undefined,employeeToken)
  await call('DELETE','users/'+manager.id,undefined,200)
  await call('DELETE','users/'+outsider.id,undefined,200)
  await call('PATCH','departments/'+child.id,{name:'renamed',parent_id:null},200)
  await call('DELETE','departments/'+child.id,undefined,200)
  await call('DELETE','departments/'+parent.id,undefined,200)
  return results
}
