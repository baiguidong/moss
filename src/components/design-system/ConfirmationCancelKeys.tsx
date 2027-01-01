import React, { useEffect, useRef, useState } from 'react'
import { DOUBLE_PRESS_TIMEOUT_MS } from '../../hooks/useDoublePress.js'
import { Text, useInput } from '../../ink.js'

type Props = {
  onCancel: () => void
  form?: boolean
  editingText?: boolean
  onClearText?: () => void
}

// Mount before the dialog's text input and exit handler. Only the active
// confirmation should consume the second key, never the surrounding session.
export function ConfirmationCancelKeys({ onCancel, form, editingText, onClearText }: Props) {
  const [hint, setHint] = useState('')
  const pending = useRef<{ key: string; timer: ReturnType<typeof setTimeout> } | undefined>(undefined)
  function reset() {
    clearTimeout(pending.current?.timer)
    pending.current = undefined
    setHint('')
  }
  useEffect(() => () => clearTimeout(pending.current?.timer), [])
  useInput((input, key, event) => {
    if (!key.ctrl || key.meta || (input !== 'c' && input !== 'd') ||
        (input === 'd' && editingText)) {
      if (pending.current) reset()
      return
    }
    event.stopImmediatePropagation()
    const confirm = pending.current && (form || input === pending.current.key)
    reset()
    if (confirm) {
      onCancel()
      return
    }
    if (input === 'c' && editingText) onClearText?.()
    pending.current = { key: input, timer: setTimeout(reset, DOUBLE_PRESS_TIMEOUT_MS) }
    setHint(`Ctrl+${input.toUpperCase()} again to cancel`)
  })
  return hint ? <Text dimColor>{hint}</Text> : null
}
