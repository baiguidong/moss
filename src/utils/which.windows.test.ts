import { expect, test } from 'bun:test'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { findWindowsCommandSync } from './which.js'

test.skipIf(process.platform !== 'win32')('Windows PATH order and new installations are visible immediately', () => {
  const root = mkdtempSync(join(tmpdir(), 'moss-which-'))
  try {
    const first = join(root, 'first directory')
    const last = join(root, 'last')
    mkdirSync(first)
    mkdirSync(last)
    const path = join(root, 'missing') + ';"' + first + '";' + last
    const lookup = (name: string) => findWindowsCommandSync(name, path, '.EXE;.CMD')
    mkdirSync(join(first, 'fixture.exe'))
    expect(lookup('fixture')).toBeNull()
    writeFileSync(join(last, 'fixture.cmd'), '')
    expect(lookup('fixture')).toBe(join(last, 'fixture.CMD'))
    writeFileSync(join(last, 'fixture.exe'), '')
    expect(lookup('fixture')).toBe(join(last, 'fixture.EXE'))
    writeFileSync(join(first, 'fixture.cmd'), '')
    expect(lookup('fixture')).toBe(join(first, 'fixture.CMD'))
    expect(lookup('fixture.exe')).toBe(join(last, 'fixture.exe'))
    expect(lookup(join(last, 'fixture'))).toBe(join(last, 'fixture.EXE'))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
