import { expect, test } from 'bun:test'
import { shellCompletion } from './completion.js'

const result = { code: 1, interrupted: false, stdout: '', stderr: '' }

test('background status retains the meaning of non-error exit codes', () => {
  expect(shellCompletion('grep missing fixture', result)).toEqual({
    status: 'completed', reason: 'No matches found',
  })
  expect(shellCompletion('diff a b', result)).toEqual({
    status: 'completed', reason: 'Files differ',
  })
  expect(shellCompletion('test -e missing', result).reason).toBe('Condition is false')
  expect(shellCompletion('false', result)).toEqual({ status: 'failed' })
  expect(shellCompletion('grep found fixture', { ...result, code: 0 })).toEqual({ status: 'completed' })
})

test('errors, signals and interrupted commands cannot become benign search results', () => {
  expect(shellCompletion('diff a b', { ...result, exitSignal: 'SIGKILL' })).toEqual({ status: 'failed' })
  for (const patch of [{ code: 2 }, { code: 143 }, { code: -1 }, { interrupted: true }, { preSpawnError: 'missing directory' }]) {
    expect(shellCompletion('grep missing fixture', { ...result, ...patch })).toEqual({ status: 'failed' })
  }
})
