import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const recordings = JSON.parse(readFileSync(new URL('./回放.json', import.meta.url)))
for (const [name, { samples, exit }] of Object.entries(recordings)) {
  assert.equal(exit, 0)
  const legacy = name.endsWith('Old')
  assert.deepEqual(samples.map(s => s.key), ['switch', 'user', 'interrupt', 'eof', 'twice'])
  for (const sample of samples) {
    const { cli, key, events, firstRelease } = sample
    const usage = cli.find(r => r.name === 'usage')
    assert.equal(usage.status, 'success')
    assert.match(usage.model, /sonnet/)
    assert.ok(usage.at >= firstRelease)
    assert.equal(sample.code, key === 'interrupt' ? 1 : 0)
    assert.equal(sample.signal, null)
    if (key === 'eof' || key === 'twice') {
      assert.deepEqual(cli.map(r => r.name), key === 'eof' ? ['usage'] : ['usage', 'second'])
      assert.ok(cli.every(r => r.status === 'success'))
      continue
    }
    const responses = cli.filter(r => r !== usage)
    assert.deepEqual(responses.map(r => r.name), {
      switch: ['model', 'result'], user: ['result'], interrupt: ['stop', 'result'],
    }[key])
    assert.ok(responses.every(r => legacy ? r.at >= usage.at : r.at < firstRelease))
    assert.equal(responses.at(-1).status, key === 'interrupt' ? 'error_during_execution' : 'success')
    assert.equal(events.length, 1)
    assert.match(events[0].model, key === 'switch' ? /haiku/ : /sonnet/)
  }
}
