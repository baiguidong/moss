import { beforeEach, describe, expect, test } from 'bun:test'
import { getEmptyToolPermissionContext } from '../Tool.js'
import { AgentTool } from '../tools/AgentTool/AgentTool.js'
import { resolveAgentTools } from '../tools/AgentTool/agentToolUtils.js'
import { resolveTeammateModel } from '../tools/shared/spawnMultiAgent.js'
import { GENERAL_PURPOSE_AGENT } from '../tools/AgentTool/built-in/generalPurposeAgent.js'
import { getPrompt } from '../tools/AgentTool/prompt.js'
import { SendMessageTool } from '../tools/SendMessageTool/SendMessageTool.js'
import { TeamCreateTool } from '../tools/TeamCreateTool/TeamCreateTool.js'
import { asSessionId } from '../types/ids.js'
import { toolToAPISchema } from './api.js'
import { runWithSessionIdContext } from './sessionIdContext.js'
import { clearToolSchemaCache, getToolSchemaCache } from './toolSchemaCache.js'

describe('Agent Teams tool exposure', () => {
  beforeEach(() => clearToolSchemaCache())

  test('named teammates check the default, allowed types and deny rules before spawning', async () => {
    const agent = { ...GENERAL_PURPOSE_AGENT, agentType: 'worker' }
    const request = (subagent_type?: string) => runWithSessionIdContext(
      asSessionId('named-worker-permissions'), null,
      () => AgentTool.call(
        { name: 'member', team_name: 'team', prompt: 'work', description: 'test', subagent_type },
        {
          getAppState: () => ({
            toolPermissionContext: { ...getEmptyToolPermissionContext(), alwaysDenyRules: { localSettings: ['Agent(worker)'] } },
          }),
          options: {
            agentDefinitions: {
              activeAgents: [GENERAL_PURPOSE_AGENT, agent],
              allowedAgentTypes: ['reviewer', 'worker'],
            },
          },
        } as unknown as Parameters<typeof AgentTool.call>[1],
        (() => { throw new Error('unexpected permission request') }),
        {} as Parameters<typeof AgentTool.call>[3],
      ),
      undefined, { CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS: '1' },
    )
    await expect(request('worker')).rejects.toThrow('denied by permission rule')
    await expect(request('general-purpose')).rejects.toThrow('not found')
    await expect(request()).rejects.toThrow('subagent_type is required')
  })

  test('large Agent lists retain all named worker restrictions exactly once', () => {
    const tools = Array.from({ length: 10000 }, (_, i) => `Agent(reviewer, worker${i % 3})`)
    const result = resolveAgentTools({ tools, source: 'localSettings' }, [AgentTool], false, true)
    expect(result.allowedAgentTypes).toEqual(['reviewer', 'worker0', 'worker1', 'worker2'])
    expect(result.resolvedTools).toEqual([AgentTool])
  })

  test('teammate launches use the subagent deployment when configured', () => {
    const old = process.env.CLAUDE_CODE_SUBAGENT_MODEL
    try {
      process.env.CLAUDE_CODE_SUBAGENT_MODEL = 'test-deployment'
      for (const model of [undefined, 'inherit', 'haiku']) {
        expect(resolveTeammateModel(model, 'lead')).toBe('test-deployment')
      }
    } finally {
      if (old === undefined) delete process.env.CLAUDE_CODE_SUBAGENT_MODEL
      else process.env.CLAUDE_CODE_SUBAGENT_MODEL = old
    }
  })

  test('include the agent list inline when attachment delivery is disabled', async () => {
    const flags = ['CLAUDE_CODE_AGENT_LIST_IN_MESSAGES', 'CLAUDE_CODE_DISABLE_ATTACHMENTS', 'CLAUDE_CODE_SIMPLE']
    const before = flags.map(key => process.env[key])
    try {
      process.env.CLAUDE_CODE_AGENT_LIST_IN_MESSAGES = '1'
      for (const key of flags.slice(1)) {
        process.env[key] = '1'
        const prompt = await getPrompt([GENERAL_PURPOSE_AGENT])
        expect(prompt).toContain('- general-purpose:')
        expect(prompt).not.toContain('listed in <system-reminder>')
        delete process.env[key]
      }
      expect(await getPrompt([GENERAL_PURPOSE_AGENT])).toContain('listed in <system-reminder>')
    } finally {
      flags.forEach((key, index) => {
        const value = before[index]
        if (value === undefined) delete process.env[key]
        else process.env[key] = value
      })
    }
  })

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

  test('team creation only suggests messaging when the caller can send', async () => {
    for (const send of [true, false, true]) {
      const schema = await toolToAPISchema(TeamCreateTool, {
        getToolPermissionContext: async () => getEmptyToolPermissionContext(),
        tools: send ? [TeamCreateTool, SendMessageTool] : [TeamCreateTool],
        agents: [],
      })
      if (!('description' in schema)) throw new Error('Expected a team description')
      expect(schema.description?.includes('SendMessage')).toBe(send)
      expect(schema.description).toContain('TaskUpdate')
    }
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
    if (!('input_schema' in disabled) || !('input_schema' in enabled)) {
      throw new Error('Expected Agent tool input schemas')
    }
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
