// Generate the Go server's embedded migration statements from the Node schema.
import { writeFileSync } from 'node:fs'
import { sqliteSchema } from '../../../server/src/model/schema/sqlite'
import { mysqlSchema } from '../../../server/src/model/schema/mysql'
import { installCronSchema } from '../../../server/src/model/schema/cron'
import { installUserDeletionSchema } from '../../../server/src/model/schema/userDeletion'
import { installUsageSchema } from '../../../server/src/model/schema/usage'
import { installCloudSharesSchema } from '../../../server/src/model/schema/cloudShares'
import { installControlPlaneSchema } from '../../../server/src/model/schema/controlPlane'
import { installRefreshTokenSchema } from '../../../server/src/model/schema/refreshTokens'
import * as apps from '../../../server/src/model/schema/serverApps'
import { BUILTIN_ROLE_TEMPLATES, PERMISSION_DEFINITIONS } from '../../../server/src/auth/permissions'
import type { Database } from '../../../server/src/model/database'

const stages = [
  [1, installCronSchema], [7, installUserDeletionSchema], [7, installUsageSchema],
  [7, installCloudSharesSchema], [7, installControlPlaneSchema], [8, installRefreshTokenSchema],
  [9, apps.installServerAppSchema], [10, apps.installServerAppRevisions],
  [11, apps.installServerAppBindings], [12, apps.installNamedServerApps], [13, apps.installServerAppToolAudiences],
] as const
type Statement = { sql: string; timezone?: boolean; missingColumn?: string }
for (const dialect of ['mysql','sqlite'] as const) {
  const base = dialect === 'mysql' ? mysqlSchema : sqliteSchema
  const groups = [{ through: 0, steps: base.map(sql => ({sql})) }]
  for (const [through,install] of stages) {
    // Compare the installer's statements with and without each optional column.
    // The Go runner evaluates these conditions while holding the schema lock.
    const columns = ['users.deleted_at','server_apps.revision','server_apps.generation',
      'server_apps.pending_json','server_apps.previous_json','server_apps.instance_name']
    async function collect(existing?: string) {
      const steps: Statement[] = []
      const db = { dialect, sql: (s:string,m:string)=>dialect==='sqlite'?s:m,
        exec: (sql:string)=>{steps.push({sql})},
        prepare: (sql:string)=>({
          all: ()=> existing && sql.includes(existing.split('.')[0]) ? [{name:existing.split('.')[1]}] : [],
          run: (...args:unknown[])=>{
            if(args.length && !sql.includes('usage_metadata')) throw new Error('Unknown parameterized migration')
            steps.push(args.length ? {sql,timezone:true} : {sql})
          },
        }),
      }
      await install(db as unknown as Database)
      return steps
    }
    const steps = await collect()
    for(const column of columns){
      const present = new Set((await collect(column)).map(step=>step.sql))
      for(const step of steps) if(!present.has(step.sql)) step.missingColumn=column
    }
    groups.push({through,steps})
  }
  writeFileSync(new URL('./'+dialect+'.json',import.meta.url), JSON.stringify(groups,null,2)+'\n')
}
writeFileSync(new URL('./roles.json',import.meta.url),JSON.stringify(BUILTIN_ROLE_TEMPLATES,null,2)+'\n')

writeFileSync(new URL('./permissions.json',import.meta.url),JSON.stringify(PERMISSION_DEFINITIONS,null,2)+'\n')

// Archived sessions use the same normalized preferences as the desktop protocol.
import { z } from 'zod/v4'
import {
  DEFAULT_ADVANCED_SETTINGS, DEFAULT_AUTO_MEMORY_SETTINGS, DEFAULT_SESSION_MEMORY_SETTINGS,
  advancedSettingsSchema, autoMemorySettingsSchema, sessionMemorySettingsSchema,
} from '../../../shared/session-settings'
const archiveSettings = Object.fromEntries(Object.entries({
  advancedSettings: [DEFAULT_ADVANCED_SETTINGS, advancedSettingsSchema()],
  autoMemory: [DEFAULT_AUTO_MEMORY_SETTINGS, autoMemorySettingsSchema()],
  sessionMemory: [DEFAULT_SESSION_MEMORY_SETTINGS, sessionMemorySettingsSchema()],
} as const).map(([key,[defaults,schema]])=>[key,{defaults,properties:z.toJSONSchema(schema).properties}]))
writeFileSync(new URL('./archive-settings.json',import.meta.url),JSON.stringify(archiveSettings,null,2)+'\n')
import {copyFileSync} from 'node:fs'
for(const name of ['hub-category-names','skillhub-preset-icons']){
  copyFileSync(new URL('../../../server/src/assets/'+name+'.json',import.meta.url),new URL('./'+name+'.json',import.meta.url))
}
// Match the public hub's emoji syntax, including pictographs outside the emoji blocks.
const pictographs: number[][] = []
for (let code = 0; code <= 0x10ffff; code++) {
  if (!/\p{Extended_Pictographic}/u.test(String.fromCodePoint(code))) continue
  const last = pictographs.at(-1)
  if (last && last[1] === code - 1) last[1] = code
  else pictographs.push([code, code])
}
writeFileSync(new URL('./pictographs.json', import.meta.url), JSON.stringify(pictographs) + '\n')
