import { expect, test } from 'bun:test'
import { SkillTool } from './SkillTool.js'

test('manual-only skills direct the model to ask the user to run the command', async () => {
  const command = {
    name: 'manual-only-fixture',
    type: 'prompt',
    loadedFrom: 'mcp',
    disableModelInvocation: true,
  }
  const validate = SkillTool.validateInput!
  const context = {
    getAppState: () => ({ mcp: { commands: [command] } }),
  } as Parameters<typeof validate>[1]
  for (const skill of [command.name, '/' + command.name]) {
    const result = await validate({ skill }, context)
    expect(result).toMatchObject({ result: false, errorCode: 4 })
    if (!result.result) {
      expect(result.message).toContain('Ask the user to run /manual-only-fixture')
      expect(result.message).toContain('Do not replicate')
    }
  }
})
