import { expect, spyOn, test } from 'bun:test'
import * as permissions from '../utils/permissions/permissions.js'
import { mkdtemp, realpath, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runWithCwdOverride } from '../utils/cwd.js'
import { createTextResultWriter, getCanUseToolFn, getPrintTurnCwd, joinPromptValues } from './print.js'

test('text results print immediately with a blank line between completed turns', () => {
  const chunks: string[] = []
  const write = createTextResultWriter(text => chunks.push(text), { maxTurns: 1 })
  write({ subtype: 'success', result: 'first' })
  expect(chunks).toEqual(['first\n'])
  write({ subtype: 'success', result: 'second\n' })
  write({ subtype: 'error_max_turns' })
  write({ subtype: 'success', result: 'last' })
  expect(chunks.join('')).toBe('first\n\nsecond\n\nError: Reached max turns (1)\n\nlast\n')
})

test('print keeps the current shell directory between turns until it disappears', async () => {
  const initial = process.cwd()
  const dir = await realpath(await mkdtemp(join(tmpdir(), 'moss-print-cwd-')))
  try {
    await runWithCwdOverride(dir, async () => {
      expect(await getPrintTurnCwd()).toBe(dir)
      expect(process.cwd()).toBe(initial)
      await rm(dir, { recursive: true })
      expect(await getPrintTurnCwd()).toBe(initial)
    })
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('plain print offers only unresolved asks to PermissionRequest hooks', async () => {
  const canUse = getCanUseToolFn(undefined, {} as never, () => [])
  const args: Parameters<typeof canUse> = [
    {} as never, { path: 'a' },
    { getAppState: () => ({ toolPermissionContext: { mode: 'default' } }) } as never,
    {} as never, 'id',
  ]
  const ask = { behavior: 'ask' as const, message: 'confirm', suggestions: [] }
  const deny = { behavior: 'deny' as const, message: 'blocked', decisionReason: { type: 'other' as const, reason: 'test' } }
  const check = spyOn(permissions, 'hasPermissionsToUseTool').mockResolvedValue(ask)
  const hook = spyOn(permissions, 'runPermissionRequestHooksForHeadlessAgent')
    .mockResolvedValueOnce(deny).mockResolvedValue(null)
  try {
    expect(await canUse(...args)).toBe(deny)
    expect(hook).toHaveBeenCalledWith(args[0], args[1], 'id', args[2], 'default', [])
    expect(await canUse(...args)).toBe(ask)
    args[5] = ask
    expect(await canUse(...args)).toBe(ask)
    args[5] = undefined
    check.mockResolvedValue(deny)
    expect(await canUse(...args)).toBe(deny)
    expect(hook).toHaveBeenCalledTimes(2)
    expect(check).toHaveBeenCalledTimes(3)
  } finally {
    hook.mockRestore()
    check.mockRestore()
  }
})

const text = (value: string) => ({ type: 'text' as const, text: value })

test('separate queued prompts at text boundaries without changing their input blocks', () => {
  const blocks = [text('a'), text('b\n')]
  expect(joinPromptValues([blocks, 'c', [text('d')]])).toEqual([
    text('a'), text('b\n\n'), text('c\n'), text('d'),
  ])
  expect(blocks[1]?.text).toBe('b\n')
  expect(joinPromptValues([blocks])).toBe(blocks)
  expect(joinPromptValues(['a', 'b'])).toBe('a\nb')
})

test('non-text boundaries do not gain text or separators', () => {
  const image = { type: 'image', source: { type: 'url', url: 'https://example.org/image' } } as const
  expect(joinPromptValues(['a', [image], 'b'])).toEqual([text('a'), image, text('b')])
})
