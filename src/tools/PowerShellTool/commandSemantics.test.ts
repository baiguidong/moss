import { expect, test } from 'bun:test'
import { interpretCommandResult } from './commandSemantics.js'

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
