import { afterEach, beforeEach, expect, test } from 'bun:test'
import { lstat, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { safeParseJSONC } from '../../utils/json.js'
import { installBindingsForZed } from './terminalSetup.js'

let dir: string
let keymap: string
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'moss-zed-'))
  keymap = join(dir, 'keymap.json')
})
afterEach(() => rm(dir, { recursive: true, force: true }))

test('Zed setup preserves comments, earlier bindings, and the symlink on repeated runs', async () => {
  const file = join(dir, 'real.json')
  await writeFile(file, '[\n// keep this\n{"bindings":{"a":"editor::SelectAll"}},\n]\n')
  await symlink(file, keymap)
  await installBindingsForZed('dark', dir)
  const text = await readFile(file, 'utf8')
  expect(text).toContain('// keep this')
  expect(safeParseJSONC(text)).toEqual([
    { bindings: { a: 'editor::SelectAll' } },
    { context: 'Terminal', bindings: { 'shift-enter': ['terminal::SendText', '\u001b\r'] } },
  ])
  await installBindingsForZed('dark', dir)
  expect((await lstat(keymap)).isSymbolicLink()).toBe(true)
  expect(await readFile(file, 'utf8')).toBe(text)
})

test('Zed setup leaves malformed or unsupported keymaps intact', async () => {
  for (const raw of ['[{"bindings":', '{"custom":true}', '[{}] invalid']) {
    await writeFile(keymap, raw)
    await installBindingsForZed('dark', dir)
    expect(await readFile(keymap, 'utf8')).toBe(raw)
  }
})

test('Zed can create a keymap without clobbering an existing custom shortcut', async () => {
  await installBindingsForZed('dark', dir)
  expect(JSON.parse(await readFile(keymap, 'utf8'))).toHaveLength(1)
  const original = '[{"bindings":{"shift-enter":"custom"}}]'
  await writeFile(keymap, original)
  await installBindingsForZed('dark', dir)
  expect(await readFile(keymap, 'utf8')).toBe(original)
})
