import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

export async function verifyManaged(dir, request, token, toGo, toNode) {
  const { sub: user } = (await request('/api/v1/auth/introspect', 'POST', JSON.stringify({token}))).body
  const api = '/api/v1/managed-resources'
  const call = async (path, method = 'GET', body) => {
    const response = await request(api + path, method, body && JSON.stringify(body), token)
    assert.equal(response.status, 200, JSON.stringify(response.body))
    return response.body
  }
  const original = 'UEsDBBQAAAAAAAAAIQBFRONrAwAAAAMAAAANAAAAZGVtby9TS0lMTC5tZG5ld1BLAQIUAxQAAAAAAAAAIQBFRONrAwAAAAMAAAANAAAAAAAAAAAAAACAAQAAAABkZW1vL1NLSUxMLm1kUEsFBgAAAAABAAEAOwAAAC4AAAAAAA=='
  const install = slug => call('/skills', 'POST', { slug, package_base64: original })
  const { resource } = await install('original')
  const policy = '/users/' + user + '/skills/policy'
  await call(policy, 'PUT', { resource_ids: [resource.id] })
  const manifest = await call('/manifest')
  const index = join(dir, 'managed-resources', 'index.json')
  const saved = JSON.parse(await readFile(index, 'utf8'))
  const [key] = Object.keys(saved.grants)
  await writeFile(index, JSON.stringify({resources:saved.resources, policies:{[key]:{mode:'allow_list',resourceIds:['original']}}}))
  await toGo()
  assert.deepEqual(await call('/manifest'), manifest)
  const { resource: distinct } = await install(resource.id)
  assert.notEqual(distinct.id, resource.id)
  assert.deepEqual(await call(policy), {resource_ids:[resource.id]})
  await call('/skills/'+resource.id,'PATCH',{enabled:false})
  await call(policy,'PUT',{resource_ids:[distinct.id]})
  const next = await call('/manifest')
  await toNode()
  assert.deepEqual(await call('/manifest'),next)
  assert.deepEqual(await call(policy),{resource_ids:[distinct.id]})
  await call('/skills/'+distinct.id,'DELETE')
  assert.deepEqual(await call(policy),{resource_ids:[]})
  console.log('PASS managed catalog: old policy conversion, distinct slug/ID, grants, replacement state and Node rollback')
}
