import { expect, spyOn, test } from 'bun:test'
import { mkdir, mkdtemp, realpath, rename, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import * as hooks from '../hooks.js'
import * as settings from './settings.js'
import { settingsChangeDetector } from './changeDetector.js'

test('linked settings reload once under the configured source, including atomic saves', async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'moss-linked-settings-')))
  const dir = join(root, 'config')
  const file = join(dir, 'settings.json')
  const target = join(root, 'user.json')
  await mkdir(dir)
  await writeFile(target, '{}')
  await symlink(target, file, 'file')
  using paths = spyOn(settings, 'getSettingsFilePathForSource')
    .mockImplementation(source => source === 'userSettings' ? file : undefined)
  using changes = spyOn(hooks, 'executeConfigChangeHooks').mockResolvedValue([])
  const events: string[] = []
  await settingsChangeDetector.resetForTesting({ stabilityThreshold: 40, pollInterval: 20 })
  const unsubscribe = settingsChangeDetector.subscribe(source => events.push(source))
  const waitFor = async (count: number) => {
    for (let i = 0; i < 100 && events.length < count; i++) await delay(25)
    expect(events).toEqual(Array(count).fill('userSettings'))
    expect(changes).toHaveBeenCalledTimes(count)
    expect(changes).toHaveBeenLastCalledWith('user_settings', file)
  }
  try {
    await settingsChangeDetector.initialize()
    await delay(350)
    await writeFile(join(root, 'other.json'), '{}')
    await delay(300)
    expect(changes).not.toHaveBeenCalled()
    await writeFile(target, '{"version":1}')
    await waitFor(1)
    await writeFile(target + '.new', '{"version":2}')
    await rename(target + '.new', target)
    await waitFor(2)
    await settingsChangeDetector.dispose()
    await writeFile(target, '{}')
    await delay(300)
    expect(changes).toHaveBeenCalledTimes(2)
  } finally {
    unsubscribe()
    await settingsChangeDetector.resetForTesting()
    await rm(root, { recursive: true, force: true })
  }
}, 15000)
