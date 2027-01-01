import { expect, test } from 'bun:test'
import type { ProcessUserInputContext } from './processUserInput.js'
import { processSlashCommand } from './processSlashCommand.js'

const context = { options: { commands: [] } } as unknown as ProcessUserInputContext
const image = {
  type: 'image',
  source: { type: 'base64', media_type: 'image/png', data: 'YWJj' },
} as const

test('a path prompt keeps earlier blocks and sends a pasted image once', async () => {
  const first = { type: 'text', text: 'Earlier text' } as const
  const path = '/tmp/a.txt [Image #7]'
  const result = await processSlashCommand(
    path, [first], [image], [], context, () => {}, 'prompt-id', false, undefined, [7],
  )
  expect(result.shouldQuery).toBe(true)
  expect(result.messages[0]).toMatchObject({
    uuid: 'prompt-id',
    message: { content: [first, { type: 'text', text: path }, image] },
    imagePasteIds: [7],
  })
})

test('plain paths stay text and a missing command with a picture stays local', async () => {
  const plain = await processSlashCommand('/tmp/a.txt', [], [], [], context, () => {})
  expect(plain.shouldQuery).toBe(true)
  expect(plain.messages[0]).toMatchObject({ message: { content: '/tmp/a.txt' } })
  const unknown = await processSlashCommand('/unknown348', [], [image], [], context, () => {})
  expect(unknown.shouldQuery).toBe(false)
  expect(unknown.resultText).toContain('Unknown skill')
})
