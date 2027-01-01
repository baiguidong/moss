import { expect, test } from 'bun:test'
import { rankUnifiedSuggestionSources } from './unifiedSuggestions.js'

test('ranks a same-name workspace file above an MCP resource', () => {
  const ranked = rankUnifiedSuggestionSources([
    {
      source: {
        type: 'mcp_resource',
        displayText: 'docs:README.md',
        description: '',
        server: 'docs',
        uri: 'README.md',
        name: 'README.md',
      },
      score: 0.01,
      order: 1,
    },
    {
      source: {
        type: 'file',
        displayText: 'README.md',
        path: 'README.md',
        filename: 'README.md',
      },
      score: 0.45,
      order: 0,
    },
  ])

  expect(ranked[0]?.source.type).toBe('file')
  expect(ranked[1]?.source.type).toBe('mcp_resource')
})

test('keeps unrelated MCP resources score-ranked', () => {
  const ranked = rankUnifiedSuggestionSources([
    {
      source: {
        type: 'file',
        displayText: 'src/readme.md',
        path: 'src/readme.md',
        filename: 'readme.md',
      },
      score: 0.6,
      order: 0,
    },
    {
      source: {
        type: 'mcp_resource',
        displayText: 'docs:guide',
        description: '',
        server: 'docs',
        uri: 'guide',
        name: 'guide',
      },
      score: 0.1,
      order: 1,
    },
  ])

  expect(ranked[0]?.source.type).toBe('mcp_resource')
})
