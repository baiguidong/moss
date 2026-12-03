import assert from 'node:assert/strict';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { startUpdateSchedule } from '../src/update-schedule.mjs';

test('an older hostd uses the desktop timer and shares its throttle with resume', { timeout: 10_000 }, async t => {
  const inputs = [];
  const errors = [];
  let checks = 0;
  let checked;
  const firstCheck = new Promise(resolve => { checked = resolve; });
  const schedule = startUpdateSchedule({
    client: { async waitForUpdateCheck(input) { inputs.push(input); return undefined; } },
    async check() { checks++; checked(); },
    onError: error => errors.push(error),
  });
  t.after(() => schedule.stop());
  schedule.resume();
  // Keep the test Host alive as Electron would while the unref'ed timer runs.
  const alive = setTimeout(() => {}, 8000);
  t.after(() => clearTimeout(alive));
  await firstCheck;
  assert.ok(inputs.some(input => input.resumedAt > 0));
  schedule.resume();
  await delay(50);
  assert.equal(checks, 1);
  assert.ok(inputs.at(-1).lastCheckAt > 0);
  schedule.stop();
  schedule.resume();
  await delay(20);
  assert.equal(checks, 1);
  assert.deepEqual(errors, []);
});
