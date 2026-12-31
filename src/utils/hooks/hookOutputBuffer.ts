// Keep draining pipes after the capture limit so writers can finish normally.
export class HookOutputBuffer {
  value = ''
  truncated = false

  constructor(private readonly limit = 1024 * 1024) {}

  append(chunk: string): string {
    if (this.truncated) return ''
    const retained = chunk.slice(0, this.limit - this.value.length)
    this.value += retained
    if (retained.length < chunk.length) {
      this.truncated = true
      this.value += '\n[Hook output truncated]'
    }
    return retained
  }
}
