import { describe, expect, test } from 'bun:test'
import { getRunningAgentCounts } from './AgentsList.js'

describe('getRunningAgentCounts', () => {
  test('groups only running local agents by agent type', () => {
    const counts = getRunningAgentCounts({
      first: { type: 'local_agent', status: 'running', agentType: 'Explore' },
      second: { type: 'local_agent', status: 'running', agentType: 'Explore' },
      finished: { type: 'local_agent', status: 'completed', agentType: 'Explore' },
      shell: { type: 'local_bash', status: 'running', agentType: 'Explore' },
      missingType: { type: 'local_agent', status: 'running' },
    })

    expect([...counts.entries()]).toEqual([['Explore', 2]])
  })
})
