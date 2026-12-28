import { beforeEach, describe, expect, test } from 'bun:test'
import { getEmptyToolPermissionContext } from '../Tool.js'
import { AgentTool } from '../tools/AgentTool/AgentTool.js'
import { GENERAL_PURPOSE_AGENT } from '../tools/AgentTool/built-in/generalPurposeAgent.js'
import { SendMessageTool } from '../tools/SendMessageTool/SendMessageTool.js'
import { asSessionId } from '../types/ids.js'
import { toolToAPISchema } from './api.js'
import { runWithSessionIdContext } from './sessionIdContext.js'
import { clearToolSchemaCache, getToolSchemaCache } from './toolSchemaCache.js'

describe('Agent Teams tool exposure', () => {
  beforeEach(() => clearToolSchemaCache())

  test('a named agent subset cannot inherit the general-purpose default', async () => {
    const render = (allowedAgentTypes?: string[]) => toolToAPISchema(AgentTool, {
      getToolPermissionContext: async () => getEmptyToolPermissionContext(),
      tools: [AgentTool],
      agents: [GENERAL_PURPOSE_AGENT, { ...GENERAL_PURPOSE_AGENT, agentType: 'worker' }],
      allowedAgentTypes,
    })
    const defaultHint = 'If omitted, the general-purpose agent is used.'
    expect(JSON.stringify(await render())).toContain(defaultHint)
    const restricted = JSON.stringify(await render(['worker']))
    expect(restricted).not.toContain(defaultHint)
    expect(restricted).toContain('subagent_type is required')
    expect(JSON.stringify(await render())).toContain(defaultHint)
  })

  test('agent descriptions follow the tools available to the caller', async () => {
    const render = (send: boolean) => toolToAPISchema(AgentTool, {
      getToolPermissionContext: async () => getEmptyToolPermissionContext(),
      tools: send ? [AgentTool, SendMessageTool] : [AgentTool],
      agents: [],
    })
    expect(JSON.stringify(await render(true))).toContain('SendMessage')
    expect(JSON.stringify(await render(false))).not.toContain('SendMessage')
    expect(JSON.stringify(await render(true))).toContain('SendMessage')
  })

  test('keeps enabled and disabled Agent schemas isolated across desktop sessions', async () => {
    const permissionContext = getEmptyToolPermissionContext()
    const render = (sessionId: string, enabled: boolean) => runWithSessionIdContext(
      asSessionId(sessionId),
      null,
      () => toolToAPISchema(AgentTool, {
        getToolPermissionContext: async () => permissionContext,
        tools: [AgentTool],
        agents: [],
      }),
      undefined,
      { CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS: enabled ? '1' : '0' },
    )

    const disabled = await render('agent-schema-disabled', false)
    const enabled = await render('agent-schema-enabled', true)
    const disabledProperties = disabled.input_schema.properties ?? {}
    const enabledProperties = enabled.input_schema.properties ?? {}

    expect(disabledProperties).not.toHaveProperty('team_name')
    expect(disabledProperties).not.toHaveProperty('name')
    expect(disabledProperties).not.toHaveProperty('task_id')
    expect(enabledProperties).toHaveProperty('team_name')
    expect(enabledProperties).toHaveProperty('name')
    expect(enabledProperties).toHaveProperty('task_id')
    expect([...getToolSchemaCache().keys()]).toContain('Agent:agent-teams=off')
    expect([...getToolSchemaCache().keys()]).toContain('Agent:agent-teams=on')
  })
})
