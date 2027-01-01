import { describe, expect, test } from 'bun:test'
import { getContextLowNotificationTransition } from './contextLowNotification.js'

const warning = {
  percentLeft: 8,
  isAboveWarningThreshold: true,
  isAboveErrorThreshold: false,
}

describe('context-low notification transition', () => {
  test('emits once when the warning threshold is crossed', () => {
    const result = getContextLowNotificationTransition(
      { aboveThreshold: false, notified: false },
      warning,
      false,
    )
    expect(result.notification).toMatchObject({
      key: 'context-low',
      text: '8% until auto-compact',
      priority: 'low',
      timeoutMs: 5000,
    })
    expect(result.state).toEqual({ aboveThreshold: true, notified: true })
  })

  test('does not emit again for rerenders while still above the threshold', () => {
    const result = getContextLowNotificationTransition(
      { aboveThreshold: true, notified: true },
      warning,
      false,
    )
    expect(result.notification).toBeUndefined()
    expect(result.state).toEqual({ aboveThreshold: true, notified: true })
  })

  test('suppression consumes the transition without showing a notification', () => {
    const result = getContextLowNotificationTransition(
      { aboveThreshold: false, notified: false },
      warning,
      true,
    )
    expect(result.notification).toBeUndefined()
    expect(result.state).toEqual({ aboveThreshold: true, notified: true })
  })

  test('resets below the threshold so a later crossing can notify again', () => {
    const below = getContextLowNotificationTransition(
      { aboveThreshold: true, notified: true },
      { ...warning, isAboveWarningThreshold: false },
      false,
    )
    expect(below.state).toEqual({ aboveThreshold: false, notified: false })
    const next = getContextLowNotificationTransition(below.state, warning, false)
    expect(next.notification?.key).toBe('context-low')
  })
})
