import { expect, test } from 'bun:test'
import { randomUUID, type UUID } from 'crypto'
import type { TranscriptMessage } from '../../types/logs.js'
import { selectBranchMessages } from './branch.js'

function entry(parentUuid: UUID | null, id?: string): TranscriptMessage {
  return {
    uuid: randomUUID(),
    parentUuid,
    timestamp: new Date().toISOString(),
    type: id ? 'assistant' : 'user',
    message: { id, content: id || !parentUuid ? 'text' : [{ type: 'tool_result' }] },
  } as TranscriptMessage
}

test('branches from the active message, not a discarded tool exchange or disk tail', () => {
  const root = entry(null)
  const old = entry(root.uuid, 'old')
  const discarded = entry(old.uuid)
  const current = entry(root.uuid, 'current')
  const tail = entry(root.uuid, 'tail')
  const all = [root, old, discarded, current, tail]
  expect(selectBranchMessages(all, [root, current])).toEqual([root, current])
  expect(selectBranchMessages(all, [entry(null)])).toEqual([])
})

test('keeps parallel tool results on the selected branch', () => {
  const root = entry(null)
  const a = entry(root.uuid, 'parallel')
  const b = entry(a.uuid, 'parallel')
  const first = entry(a.uuid)
  const second = entry(b.uuid)
  const all = [root, a, b, first, second]
  const selected = selectBranchMessages(all, [root, a, first])
  expect(selected).toHaveLength(all.length)
  expect(new Set(selected)).toEqual(new Set(all))
})
