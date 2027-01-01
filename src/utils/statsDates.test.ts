import { expect, test } from 'bun:test'
import { execFileSync } from 'node:child_process'
import { activityDayCount } from './statsCache.js'

test('activity span counts calendar days once even over a clock change', () => {
  expect(activityDayCount([])).toBe(0)
  expect(activityDayCount([{ date: '2026-11-01' }])).toBe(1)
  expect(activityDayCount([{ date: '2026-10-31' }, { date: '2026-11-02' }])).toBe(3)
})

function localSnapshot(zone: string, instant: string, activity: string) {
  // Bun caches the timezone during a test run. Start with the desired TZ.
  const script = `
    import { generateHeatmap } from './heatmap.ts'
    import { toDateString } from './statsCache.ts'
    const today = new Date('${instant}')
    const grid = generateHeatmap([
      { date: '${activity}', messageCount: 2, sessionCount: 1, toolCallCount: 0 },
    ], { showMonthLabels: false, today })
    console.log(JSON.stringify({
      offset: today.getTimezoneOffset(),
      date: toDateString(today),
      row: grid.split('\\n').slice(0, 7).findIndex(line => line.includes('█')),
    }))
  `
  return JSON.parse(execFileSync(process.execPath, ['-e', script], {
    cwd: import.meta.dir, env: { ...process.env, TZ: zone }, encoding: 'utf8',
  }))
}

test('statistics count a local December session before UTC New Year', () => {
  expect(localSnapshot('America/Los_Angeles', '2026-01-01T04:00:00Z', '2025-12-31'))
    .toEqual({ offset: 480, date: '2025-12-31', row: 3 })
})

test('the grid keeps Sunday in its row east of UTC', () => {
  expect(localSnapshot('Asia/Shanghai', '2026-08-02T18:00:00Z', '2026-08-02'))
    .toEqual({ offset: -480, date: '2026-08-03', row: 0 })
})

test('a skipped midnight earlier in the grid cannot push today into the future', () => {
  expect(localSnapshot('America/Sao_Paulo', '2018-11-05T15:00:00Z', '2018-11-05'))
    .toEqual({ offset: 120, date: '2018-11-05', row: 1 })
})
