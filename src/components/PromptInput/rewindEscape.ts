// A terminal reports a held Escape as separate presses, even after the
// double press that cleared the draft. Wait for a gap before arming rewind.
const ESCAPE_REPEAT_MS = 150

export function createRewindEscapeGuard() {
  let lastClearOrRepeat: number | undefined
  return {
    cleared(now: number) {
      lastClearOrRepeat = now
    },
    isRepeat(now: number) {
      if (lastClearOrRepeat !== undefined && now - lastClearOrRepeat < ESCAPE_REPEAT_MS) {
        lastClearOrRepeat = now
        return true
      }
      lastClearOrRepeat = undefined
      return false
    },
  }
}
