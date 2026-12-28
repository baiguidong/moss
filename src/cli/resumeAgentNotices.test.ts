import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createUserMessage } from '../utils/messages.js'
import { resumeAgentNotices } from './resumeAgentNotices.js'

const id = 'a1234567890abcdef'
function launch(agentId = id) {
  return createUserMessage({
    content: 'Agent launched',
    toolUseResult: { status: 'async_launched', agentId, description: 'one <two>' },
  })
}
const running = async () => ({ agentType: 'general-purpose', status: 'running' as const })

test('resuming twice reports one unfinished agent as a task notice', async () => {
  const initial = [launch(), launch()]
  const notices = await resumeAgentNotices(initial, running)
  assert.equal(notices.length, 1)
  const notice = notices[0]!
  assert.equal(notice.isMeta, true)
  assert.equal(notice.origin?.kind, 'task-notification')
  assert.match(String(notice.message.content), /one &lt;two&gt;/)
  assert.match(String(notice.message.content), /<status>stopped<\/status>/)
  assert.match(String(notice.message.content), /SendMessage/)
  assert.deepEqual(await resumeAgentNotices([...initial, notice], running), [])
})

test('resume ignores terminal, missing, invalid and team records', async () => {
  for (const status of ['completed', 'failed'] as const) {
    assert.deepEqual(await resumeAgentNotices([launch()], async () => ({ ...await running(), status })), [])
  }
  assert.deepEqual(await resumeAgentNotices([launch()], async () => null), [])
  assert.deepEqual(await resumeAgentNotices([launch()], async () => ({ ...await running(), teamName: 'squad' })), [])
  assert.deepEqual(await resumeAgentNotices([launch()], async () => { throw new SyntaxError() }), [])
  let reads = 0
  await resumeAgentNotices([launch('a../../-1234567890abcdef')], async () => { reads++; return running() })
  assert.equal(reads, 0)
})
