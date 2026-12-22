import { expect, test } from 'bun:test'
import { SettingsSchema } from './types.js'

for (const field of ['enabledMcpjsonServers', 'disabledMcpjsonServers'] as const) {
  test(`${field} accepts one simple name and preserves other rules`, () => {
    const permissions = { deny: ['mcp__fixture__probe'] }
    for (const name of ['fixture', '8', 'a-b_c8', 'a__b']) {
      expect(SettingsSchema().parse({ [field]: name, permissions })).toMatchObject({
        [field]: [name],
        permissions,
      })
    }
    const names = ['fixture', 'a.b']
    expect(SettingsSchema().parse({ [field]: names })[field]).toEqual(names)
  })

  test(`${field} does not split, trim or coerce other inputs`, () => {
    for (const value of ['', ' fixture ', 'a.b', 'a,b', '*', '中文', 123]) {
      expect(SettingsSchema().safeParse({ [field]: value }).success).toBe(false)
    }
  })
}
