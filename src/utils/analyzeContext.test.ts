import { expect, test } from 'bun:test'
import { reconcileMessageTokens } from './analyzeContext.js'

test('context message breakdown reconciles to API input usage', () => {
  expect(reconcileMessageTokens(200, 800, 1500)).toBe(700)
})

test('context message estimate remains when API usage is unavailable or lower', () => {
  expect(reconcileMessageTokens(200, 800, null)).toBe(200)
  expect(reconcileMessageTokens(200, 800, 700)).toBe(200)
})
