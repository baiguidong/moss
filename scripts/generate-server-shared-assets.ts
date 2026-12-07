import { writeFileSync } from 'node:fs'
// Archived sessions use the same normalized preferences as the desktop protocol.
import { z } from 'zod/v4'
import {
  DEFAULT_ADVANCED_SETTINGS, DEFAULT_AUTO_MEMORY_SETTINGS, DEFAULT_SESSION_MEMORY_SETTINGS,
  advancedSettingsSchema, autoMemorySettingsSchema, sessionMemorySettingsSchema,
} from '../shared/session-settings'
const output = new URL('../services/moss-server/schema/', import.meta.url)
const archiveSettings = Object.fromEntries(Object.entries({
  advancedSettings: [DEFAULT_ADVANCED_SETTINGS, advancedSettingsSchema()],
  autoMemory: [DEFAULT_AUTO_MEMORY_SETTINGS, autoMemorySettingsSchema()],
  sessionMemory: [DEFAULT_SESSION_MEMORY_SETTINGS, sessionMemorySettingsSchema()],
} as const).map(([key,[defaults,schema]])=>[key,{defaults,properties:z.toJSONSchema(schema).properties}]))
writeFileSync(new URL('archive-settings.json', output),JSON.stringify(archiveSettings,null,2)+'\n')
// Match the public hub's emoji syntax, including pictographs outside the emoji blocks.
const pictographs: number[][] = []
for (let code = 0; code <= 0x10ffff; code++) {
  if (!/\p{Extended_Pictographic}/u.test(String.fromCodePoint(code))) continue
  const last = pictographs.at(-1)
  if (last && last[1] === code - 1) last[1] = code
  else pictographs.push([code, code])
}
writeFileSync(new URL('pictographs.json', output), JSON.stringify(pictographs) + '\n')
