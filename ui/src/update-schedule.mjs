import { setTimeout as delay } from 'node:timers/promises';

// Older binaries have no schedule endpoint. The interval is anchored to
// desktop startup, even when a resume check suppresses one periodic tick.
function legacyDue({ startedAt, lastCheckAt, resumedAt }) {
  const interval = 6 * 60 * 60 * 1000;
  const eligible = lastCheckAt + 60_000;
  const period = Math.max(1, Math.ceil((eligible - startedAt) / interval));
  let due = startedAt + period * interval;
  if (startedAt + 5000 >= eligible) due = Math.min(due, startedAt + 5000);
  if (resumedAt >= eligible) due = Math.min(due, resumedAt);
  return due;
}

export function startUpdateSchedule({ client, check, onError }) {
  const schedule = { startedAt: Date.now(), lastCheckAt: 0, resumedAt: 0 };
  let stopped = false;
  let waiting;
  async function listen() {
    let retryMs = 250;
    while (!stopped) {
      waiting = new AbortController();
      const { signal } = waiting;
      try {
        const due = await client.waitForUpdateCheck({ ...schedule }, signal);
        if (due === undefined) {
          await delay(Math.max(0, legacyDue(schedule) - Date.now()), undefined, { signal, ref: false });
        }
        signal.throwIfAborted();
        schedule.lastCheckAt = Date.now();
        schedule.resumedAt = 0;
        retryMs = 250;
        void check().catch(onError);
      } catch (error) {
        if (signal.aborted) continue;
        if (retryMs === 250) onError(error);
        await delay(retryMs, undefined, { signal, ref: false }).catch(() => {});
        retryMs = Math.min(5000, retryMs * 2);
      }
    }
  }
  void listen();
  return {
    resume() {
      schedule.resumedAt = Date.now();
      waiting.abort();
    },
    stop() {
      stopped = true;
      waiting.abort();
    },
  };
}
