import { expect, spyOn, test } from 'bun:test'
import * as debug from '../debug.js'
import { emitHookResponse } from './hookEvents.js'

test('failed hooks log both streams and the status even for a silent command', () => {
  using log = spyOn(debug, 'logForDebugging').mockImplementation(() => {})
  const result = {
    hookId: 'example', hookName: 'test', hookEvent: 'Stop', output: '',
    outcome: 'error' as const, exitCode: 7, stdout: '', stderr: '',
  }
  emitHookResponse(result)
  expect(log.mock.calls[0]?.[0]).toContain('status code 7')
  emitHookResponse({ ...result, stdout: 'normal output', stderr: 'failure details' })
  const detail = log.mock.calls[1]?.[0]
  expect(detail).toContain('normal output')
  expect(detail).toContain('failure details')
  expect(detail).toContain('status code 7')
})
