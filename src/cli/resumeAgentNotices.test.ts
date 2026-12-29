import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createUserMessage } from '../utils/messages.js'
import { resumeAgentNotices } from './resumeAgentNotices.js'

const id = 'a1234567890abcdef'
function launch(agentId = id, description = 'one <two>') {
  return createUserMessage({
    content: 'Agent launched',
    toolUseResult: { status: 'async_launched', agentId, description },
  })
}
const running = async () => ({ agentType: 'general-purpose', status: 'running' as const })

test('multiple unfinished agents share a notice and every id is acknowledged on resume', async () => {
  const second = 'a234567890abcdef1'
  const done = 'a34567890abcdef12'
  const initial = [launch(), launch(second, 'three & four'), launch(done)]
  const notices = await resumeAgentNotices(initial, async agentId => agentId === done ? null : running())
  assert.equal(notices.length, 1)
  const content = String(notices[0]!.message.content)
  assert.deepEqual([...content.matchAll(/<task-id>([^<]+)<\/task-id>/g)].map(match => match[1]), [id, second])
  assert.match(content, /2 background agents/)
  assert.match(content, /one &lt;two&gt;/)
  assert.match(content, /three &amp; four/)
  assert.match(content, /SendMessage/)
  assert.deepEqual(await resumeAgentNotices([...initial.slice(0, 2), ...notices], running), [])
})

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

test('resumed task descriptions are bounded single-line text', async () => {
  const summary = async (description: string) => {
    const [notice] = await resumeAgentNotices([launch(id, description)], running)
    return String(notice!.message.content).match(/Background agent "([\s\S]*?)" has/)?.[1]
  }
  assert.equal(await summary('\x1b[31mone\x1b[0m\r\n\t<two>'), 'one &lt;two&gt;')
  assert.equal(await summary('\x00\x07\n'), id)
  assert.equal(await summary('\u4efb\u52a1' + '\u{20000}'.repeat(9000)),
    '\u4efb\u52a1' + '\u{20000}'.repeat(253) + '\u2026')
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
