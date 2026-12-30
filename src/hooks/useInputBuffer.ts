import { useCallback, useState } from 'react'
import type { PastedContent } from '../utils/config.js'

export type BufferEntry = {
  text: string
  cursorOffset: number
  pastedContents: Record<number, PastedContent>
  timestamp: number
}

export type UseInputBufferProps = {
  maxBufferSize: number
  debounceMs: number
}

export type UseInputBufferResult = {
  pushToBuffer: (
    text: string,
    cursorOffset: number,
    pastedContents?: Record<number, PastedContent>,
    discrete?: boolean,
  ) => void
  undo: () => BufferEntry | undefined
  canUndo: boolean
  clearBuffer: () => void
}

// Store the state *before* each edit. A deletion must not be grouped with
// typing that preceded it, even when undo arrives in the same input batch.
export function createInputHistory(maxBufferSize: number, debounceMs: number) {
  const entries: BufferEntry[] = []
  let typingSince: number | undefined
  return {
    push(entry: BufferEntry, discrete: boolean) {
      if (!discrete && typingSince !== undefined &&
          entry.timestamp - typingSince < debounceMs) return
      typingSince = discrete ? undefined : entry.timestamp
      entries.push(entry)
      if (entries.length > maxBufferSize) entries.shift()
    },
    undo() {
      typingSince = undefined
      return entries.pop()
    },
    clear() {
      typingSince = undefined
      entries.length = 0
    },
    get canUndo() {
      return entries.length > 0
    },
  }
}

export function useInputBuffer({
  maxBufferSize,
  debounceMs,
}: UseInputBufferProps): UseInputBufferResult {
  const [history] = useState(() => createInputHistory(maxBufferSize, debounceMs))
  const [canUndo, setCanUndo] = useState(false)
  const pushToBuffer = useCallback<UseInputBufferResult['pushToBuffer']>(
    (text, cursorOffset, pastedContents = {}, discrete = true) => {
      history.push({ text, cursorOffset, pastedContents, timestamp: Date.now() }, discrete)
      setCanUndo(history.canUndo)
    },
    [history],
  )
  const undo = useCallback(() => {
    const entry = history.undo()
    setCanUndo(history.canUndo)
    return entry
  }, [history])
  const clearBuffer = useCallback(() => {
    history.clear()
    setCanUndo(false)
  }, [history])

  return { pushToBuffer, undo, canUndo, clearBuffer }
}
