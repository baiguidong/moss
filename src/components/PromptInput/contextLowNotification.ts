export type ContextLowNotificationState = {
  aboveThreshold: boolean
  notified: boolean
}

type WarningState = {
  percentLeft: number
  isAboveWarningThreshold: boolean
  isAboveErrorThreshold: boolean
}

export type ContextLowNotification = {
  key: 'context-low'
  text: string
  color: 'error' | 'warning'
  priority: 'low'
  timeoutMs: 5000
}

export function getContextLowNotificationTransition(
  previous: ContextLowNotificationState,
  warning: WarningState,
  suppressed: boolean,
): {
  state: ContextLowNotificationState
  notification?: ContextLowNotification
} {
  if (!warning.isAboveWarningThreshold) {
    return {
      state: { aboveThreshold: false, notified: false },
    }
  }

  if (previous.aboveThreshold && previous.notified) {
    return { state: previous }
  }

  if (suppressed) {
    return {
      state: { aboveThreshold: true, notified: true },
    }
  }

  return {
    state: { aboveThreshold: true, notified: true },
    notification: {
      key: 'context-low',
      text: warning.isAboveErrorThreshold
        ? `Context low (${warning.percentLeft}% remaining) · Run /compact to compact & continue`
        : `${warning.percentLeft}% until auto-compact`,
      color: warning.isAboveErrorThreshold ? 'error' : 'warning',
      priority: 'low',
      timeoutMs: 5000,
    },
  }
}
