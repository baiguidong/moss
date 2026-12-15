import type { Client } from '@modelcontextprotocol/sdk/client/index.js'

const clock = {
  now: () => performance.now(),
  schedule: (run: () => void, delay: number) => {
    setTimeout(run, delay).unref()
  },
}

// Only notifications received while a refresh is in flight increase the delay.
// A quiet refresh resets backoff, but leaves a one-second minimum interval.
export function listChangeHandler(
  client: Pick<Client, 'transport'>,
  refresh: () => Promise<void>,
  timer = clock,
) {
  const transport = client.transport
  let lastEnd = -Infinity
  let delay = 1000
  let busy = false
  let pending: ReturnType<typeof Promise.withResolvers<void>> | undefined

  function schedule() {
    busy = true
    const wait = lastEnd + delay - timer.now()
    if (wait > 0) timer.schedule(run, wait)
    else void run()
  }

  async function run() {
    const current = pending!
    pending = undefined
    try {
      if (transport && client.transport === transport) await refresh()
      current.resolve()
    } catch (error) {
      current.reject(error)
    } finally {
      lastEnd = timer.now()
      if (pending) {
        schedule()
        delay = Math.min(delay * 2, 30_000)
      } else {
        busy = false
        delay = 1000
      }
    }
  }

  return () => {
    const batch = pending ??= Promise.withResolvers<void>()
    if (!busy) schedule()
    return batch.promise
  }
}
