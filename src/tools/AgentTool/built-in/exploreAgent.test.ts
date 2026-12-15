import { expect, test } from 'bun:test'
import { getAgentModel } from '../../../utils/model/agent.js'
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
