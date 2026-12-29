import { expect, test } from 'bun:test'
import { interpretCommandResult } from './commandSemantics.js'
import type { ParsedCommandElement } from '../../utils/powershell/parser.js'

function parsed(name: string, ...args: string[]): ParsedCommandElement {
  return { name, nameType: 'application', elementType: 'CommandAst', args, text: [name, ...args].join(' ') }
}

test('searches and Git comparisons recognize negative results without splitting quoted arguments', () => {
  for (const cmd of [
    parsed('git', 'diff', '--no-index', 'a.txt', 'b.txt'),
    parsed('git.exe', 'grep', 'missing'),
    parsed('egrep', 'missing'), parsed('fgrep.exe', 'missing'),
    parsed('rg', "'x|y'"), parsed('grep', '"x;y"'),
  ]) {
    expect(interpretCommandResult(cmd.text, 1, '', '', [cmd]).isError).toBe(false)
    expect(interpretCommandResult(cmd.text, 2, '', '', [cmd]).isError).toBe(true)
  }
  expect(interpretCommandResult('git commit', 1, '', '', [parsed('git', 'commit')]).isError).toBe(true)
  expect(interpretCommandResult('git diff; exit 1', 1, '', '').isError).toBe(true)
})

test('formatting a search preserves the native search status', () => {
  const check = (code: number, ...pipeline: ParsedCommandElement[]) =>
    interpretCommandResult(pipeline.map(cmd => cmd.text).join(' | '), code, '', '', pipeline).isError
  const format = parsed('Format-Table')
  for (const search of [parsed('rg'), parsed('grep'), parsed('findstr'), parsed('git', 'grep')]) {
    expect(check(1, search, parsed('Select-Object', '-First', '1'))).toBe(false)
    expect(check(1, search, format, parsed('Out-String'))).toBe(false)
    expect(check(2, search, format)).toBe(true)
    expect(check(1, search, parsed('node.exe'), format)).toBe(true)
  }
  expect(check(1, parsed('git', 'status'), format)).toBe(true)
  expect(check(1, parsed('rg'), parsed('Format-Table.exe'))).toBe(true)
  expect(check(1, parsed('rg'), parsed('Set-Content', 'file'))).toBe(true)
})

for (const name of ['where', 'fc', 'diff']) {
  test(name + '.exe distinguishes a negative result from an execution failure', () => {
    const result = (command: string, code: number) =>
      interpretCommandResult(command, code, '', '').isError
    expect(result(name + '.exe a b', 0)).toBe(false)
    expect(result(name + '.exe a b', 1)).toBe(false)
    expect(result('& "C:\\Program Files\\tools\\' + name + '.EXE" a b', 1)).toBe(false)
    expect(result(name + '.exe a b', 2)).toBe(true)
    expect(result(name + '.exe a b', -1)).toBe(true)
    expect(result(name + ' a b', 1)).toBe(true)
  })
}
