import { expect, test } from 'bun:test'
import { detectGitOperation } from './gitOperationTracking.js'

const url = 'https://github.com/example/demo/pull/42'
const endpoint = 'repos/example/demo/pulls'

test('GitHub API pull requests distinguish reads, creates and merges', () => {
  for (const args of [
    `"${endpoint}" --input body.json`,
    `-X POST ${endpoint}`,
    `${endpoint} -f title=hello`,
    '\\\n  ' + endpoint + ' --method POST',
  ]) {
    expect(detectGitOperation('gh api ' + args, url).pr).toEqual({
      number: 42, url, action: 'created',
    })
  }
  for (const args of [endpoint, `${endpoint} -X GET -f page=1`, `${endpoint}/42/comments -X POST`]) {
    expect(detectGitOperation('gh api ' + args, url).pr).toBeUndefined()
  }
  expect(detectGitOperation(`gh api ${endpoint}/42/merge -X PUT`, url).pr?.action).toBe('merged')
})
