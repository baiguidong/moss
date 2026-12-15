import { expect, test } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { SDKSessionWritesLostMessageSchema } from '../entrypoints/sdk/coreSchemas.js'
import { PrintWriteFailures } from './printWriteFailures.js'

test('reports only full disk and quota errors, preserving the first code per destination', () => {
  const writes = new PrintWriteFailures()
  const id = randomUUID()
  expect(writes.record('global_config', 'EIO', 'moss.json')).toBe(false)
  expect(writes.report(id, false, 0)).toBeUndefined()
  writes.record('global_config', 'EDQUOT', 'moss.json')
  writes.record('global_config', 'ENOSPC', 'moss.json')
  const result = writes.report(id, false, 0)!
  expect(result.exitCode).toBe(1)
  expect(result.message).toContain('EDQUOT')
  expect(result.message).not.toContain('transcript')
  expect(result.event).toBeUndefined()
  expect(writes.report(id, true, 0)?.event?.transcript_session_ids).toBeUndefined()
})

test('streaming clients get one typed notice with the owning session of each transcript', () => {
  const writes = new PrintWriteFailures()
  const id = randomUUID()
  const other = randomUUID()
  writes.record('global_config', 'EDQUOT', 'moss.json')
  writes.record('transcript', 'ENOSPC', join('projects', id + '.jsonl'))
  writes.record('transcript', 'EDQUOT', join('projects', id, 'subagents', 'agent-test.jsonl'))
  writes.record('transcript', 'EDQUOT', join('projects', other, 'subagents', 'agent-other.jsonl'))
  const result = writes.report(id, true, 0)!
  expect(result.exitCode).toBe(0)
  expect(SDKSessionWritesLostMessageSchema().parse(result.event)).toMatchObject({
    type: 'system', subtype: 'session_writes_lost', session_id: id,
    error_code: 'ENOSPC', lost: ['transcript', 'global_config'],
    transcript_session_ids: [id, other],
  })
  const failed = writes.report(id, true, 1)!
  expect(failed.exitCode).toBe(1)
  expect(failed.event).toBeUndefined()
})
