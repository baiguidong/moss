import assert from 'node:assert/strict'
import { readFile, rm, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

export async function exerciseSettings(dir, request, token) {
  const path = join(dir, 'settings.json')
  await rm(path, { force: true })
  const results = []
  const call = async (route, method, body, status = 200) => {
    const response = await request('/api/v1/' + route, method, body && JSON.stringify(body), token)
    assert.equal(response.status, status)
    results.push(response)
    return response.body
  }
  await call('settings/system', 'GET')
  await call('webui/snapshot-policy', 'GET')
  const catalog = await call('settings/models', 'POST', {})
  assert.deepEqual(catalog.models, ['model-one', 'model-two'])
  await writeFile(path, JSON.stringify({
    unknown: { keep: true }, env: { KEEP: 'x', MOSS_MODEL_BASE_URL: 'old' },
    model: 'flat', models: { text: { model: 'nested', extra: 7, thinking: { extra: 8 } } },
    openIM: { enabled: false, secret: 'fixture-secret' },
  }))
  assert.equal((await call('settings/system', 'GET')).model, 'nested')
  const patch = body => call('settings/system', 'PATCH', body)
  await patch({
    models: {text: { model: ' model-one ', fastModel: 'model-one', availableModels: [' model-one', 'model-two', 'model-one'],
      declaredContextByModel: {'model-one': 700000}, thinking: {mode: 'disabled', budgetTokens: 4096} }},
    maxTurns: '175trailing', openIM: {apiUrl: 'https://im.test///'}, resourceControl: {enforceServerManagedSkillsExperts: true},
    webui: {snapshots: {maxBytesPerEnvironment: 4096}},
  })
  for (const webui of [null, {snapshots: []}, {snapshots: {extra: 1}}, {snapshots: {maxSnapshotsPerEnvironment: 0}}]) {
    await call('settings/system', 'PATCH', {webui}, 400)
  }
  await patch({webui: {snapshots: {maxSnapshotsPerEnvironment: 7}}})
  assert.deepEqual(await call('webui/snapshot-policy','GET'), {maxSnapshotsPerEnvironment: 7, maxBytesPerEnvironment: 4096})
  assert.equal((await stat(path)).mode & 0o777, 0o600)
  const disk = JSON.parse(await readFile(path, 'utf8'))
  assert.deepEqual(disk.env, {KEEP: 'x'})
  assert.equal(disk.models.text.thinking.extra, 8)
  assert.equal(disk.openIM.secret, 'fixture-secret')
  const final = await call('settings/system','GET')
  return {results, disk, final}
}
