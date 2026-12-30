import { expect, test } from 'bun:test'
import { validateBoundedIntEnvVar } from './envValidation.js'

const parse = (value?: string) =>
  validateBoundedIntEnvVar('CLAUDE_CODE_MAX_OUTPUT_TOKENS', value, 32000, 64000)

test('bounded integer settings parse the entire value before applying caps', () => {
  for (const [value, effective] of [
    [undefined, 32000], ['10000', 10000], ['1e4', 10000], ['64k', 64000],
    ['1.5k', 1500], [' 2K ', 2000], ['2.5E+2', 250],
  ] as const) {
    expect(parse(value)).toMatchObject({ effective, status: 'valid' })
  }
  expect(parse('1e6')).toMatchObject({ effective: 64000, status: 'capped' })
})

test('invalid units, partial numbers and non-positive values use the default', () => {
  for (const value of ['60s', '12ms', '2junk', '0', '-3', '1.25', '1e', '1e-1', 'Infinity', '0x10']) {
    expect(parse(value)).toMatchObject({ effective: 32000, status: 'invalid' })
  }
})
