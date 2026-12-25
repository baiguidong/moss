import { expect, test } from 'bun:test'
import { getAgentModel, getSavedAgentModel } from '../../../utils/model/agent.js'
import { EXPLORE_AGENT } from './exploreAgent.js'

test('Explore inherits the caller model without forcing the lightweight provider', () => {
  const override = process.env.CLAUDE_CODE_SUBAGENT_MODEL
  try {
    delete process.env.CLAUDE_CODE_SUBAGENT_MODEL
    expect(EXPLORE_AGENT.modelRole).toBeUndefined()
    for (const main of ['third-party-local', 'gateway/alias', 'claude-sonnet-4-6']) {
      expect(getAgentModel(EXPLORE_AGENT.model, main)).toBe(main)
    }
    process.env.CLAUDE_CODE_SUBAGENT_MODEL = 'sub-override'
    expect(getAgentModel(EXPLORE_AGENT.model, 'third-party-local')).toBe('sub-override')
  } finally {
    if (override === undefined) delete process.env.CLAUDE_CODE_SUBAGENT_MODEL
    else process.env.CLAUDE_CODE_SUBAGENT_MODEL = override
  }
})

test('resuming preserves a named override or the original inherited model', () => {
  const original = process.env.CLAUDE_CODE_SUBAGENT_MODEL
  try {
    delete process.env.CLAUDE_CODE_SUBAGENT_MODEL
    const saved = { model: 'gateway/deployment-1', modelNotNamed: true }
    const resume = (metadata: typeof saved | { model?: string }) => {
      const { model, inheritedModel } = getSavedAgentModel(metadata)
      return getAgentModel('inherit', 'gateway/deployment-2', model, 'default', inheritedModel)
    }
    expect(resume(saved)).toBe('gateway/deployment-1')
    expect(resume({ model: 'haiku' })).toBe(getAgentModel('haiku', 'gateway/deployment-2'))
    expect(resume({})).toBe('gateway/deployment-2')
    expect(resume({ model: 'unknown-alias' })).toBe('gateway/deployment-2')
    expect(resume({ ...saved, model: ' ' })).toBe('gateway/deployment-2')
    process.env.CLAUDE_CODE_SUBAGENT_MODEL = 'user-override'
    expect(resume(saved)).toBe('user-override')
  } finally {
    if (original === undefined) delete process.env.CLAUDE_CODE_SUBAGENT_MODEL
    else process.env.CLAUDE_CODE_SUBAGENT_MODEL = original
  }
})
