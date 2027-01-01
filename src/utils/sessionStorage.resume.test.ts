import { expect, test } from 'bun:test'
import { isSdkResumeEntrypoint } from './sessionStorage.js'

test('interactive resume excludes print and SDK entrypoints only', () => {
  expect(isSdkResumeEntrypoint('sdk-cli')).toBe(true)
  expect(isSdkResumeEntrypoint('sdk-ts')).toBe(true)
  expect(isSdkResumeEntrypoint('sdk-py')).toBe(true)
  expect(isSdkResumeEntrypoint('cli')).toBe(false)
  expect(isSdkResumeEntrypoint('local-agent')).toBe(false)
  expect(isSdkResumeEntrypoint(undefined)).toBe(false)
})
