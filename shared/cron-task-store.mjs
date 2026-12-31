import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import lockfile from 'proper-lockfile';
import { parseMossCronExpression } from './desktop-cron-expression.mjs';

const isStoreEntry = task => typeof task?.id === 'string';
// CLI session reminders share the app inventory, never the desktop scheduler.
const isSchedule = task => isStoreEntry(task) && task.cliSessionIds === undefined && typeof task.prompt === 'string'
  && typeof task.cron === 'string' && parseMossCronExpression(task.cron) !== null;

async function readEntries(filePath) {
  let raw;
  try { raw = await readFile(filePath, 'utf8'); }
  catch (error) { if (error.code === 'ENOENT') return []; throw error; }
  const parsed = JSON.parse(raw);
  if (!Array.isArray(parsed?.tasks)) throw new Error('Invalid cron task file.');
  return parsed.tasks;
}

export async function readCronTaskStore(filePath) {
  return (await readEntries(filePath)).filter(isStoreEntry);
}

export async function readScheduledCronTasks(filePath) {
  return (await readEntries(filePath)).filter(isSchedule);
}

export function updateScheduledCronTasks(filePath, update) {
  return updateStore(filePath, update, isSchedule);
}

export function updateCronTaskStore(filePath, update) {
  return updateStore(filePath, update, isStoreEntry);
}

// Both the Agent and desktop mutate this file. Lock the entire update and
// replace atomically so a timer cannot overwrite a concurrent create/delete.
async function updateStore(filePath, update, accepts) {
  await mkdir(dirname(filePath), { recursive: true });
  const release = await lockfile.lock(filePath, {
    realpath: false,
    stale: 10_000,
    retries: { retries: 50, minTimeout: 10, maxTimeout: 100 },
  });
  const temporary = `${filePath}.${randomUUID()}.tmp`;
  try {
    const tasks = [];
    const skipped = [];
    for (const entry of await readEntries(filePath)) {
      (accepts(entry) ? tasks : skipped).push(entry);
    }
    const previous = JSON.stringify(tasks);
    const result = update(tasks);
    if (JSON.stringify(tasks) === previous) return result;
    await writeFile(temporary, `${JSON.stringify({ tasks: [...tasks, ...skipped] }, null, 2)}\n`, { mode: 0o600 });
    await rename(temporary, filePath);
    return result;
  } finally {
    await unlink(temporary).catch(() => {});
    await release();
  }
}
