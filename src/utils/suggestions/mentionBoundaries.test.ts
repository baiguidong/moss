import { expect, test } from 'bun:test'
import { extractAgentMentions, extractAtMentionedFiles, extractMcpResourceMentions, parseAtMentionedFileLines } from '../attachments.js'

test('file mentions accept numeric line fragments with or without an uppercase L', () => {
  const filename = 'note.txt'
  for (const fragment of ['10-12', 'L10-12']) {
    expect(parseAtMentionedFileLines(filename + '#' + fragment)).toEqual({
      filename, lineStart: 10, lineEnd: 12,
    })
  }
  expect(parseAtMentionedFileLines('note.txt#5')).toEqual({ filename, lineStart: 5, lineEnd: 5 })
  for (const fragment of ['heading', 'L10-L12', 'l10-12']) {
    expect(parseAtMentionedFileLines(filename + '#' + fragment)).toEqual({
      filename, lineStart: undefined, lineEnd: undefined,
    })
  }
})

test('only the first 100 distinct file mentions are looked up, with quoted paths first', () => {
  const paths = Array.from({ length: 2000 }, (_, i) => 'file' + i + '.txt')
  const input = '@file0.txt '.repeat(100) + paths.map(path => '@' + path).join(' ')
  expect(extractAtMentionedFiles(input)).toEqual(paths.slice(0, 100))
  expect(extractAtMentionedFiles(input + ' @"test file.txt" @"review (agent)"')).toEqual([
    'test file.txt', ...paths.slice(0, 99),
  ])
})
import { findMidInputSlashCommand, findSlashCommandPositions } from './commandSuggestions.js'

test('agent mentions ignore trailing punctuation while preserving scoped names', () => {
  expect(extractAgentMentions(
    '@agent-check. @agent-check @agent-dev:review.v2... @agent-notes.: @"name. (agent)"',
  )).toEqual(['name.', 'agent-check', 'agent-dev:review.v2', 'agent-notes'])
})

test('CJK sentence punctuation delimits slash completions and model attachments', () => {
  for (const boundary of ['。', '、', '？', '！', ' ']) {
    const prefix = '请看' + boundary
    const command = prefix + '/compact 然后继续'
    expect(findMidInputSlashCommand(command, prefix.length + 4)).toEqual({
      token: '/compact', startPos: prefix.length, partialCommand: 'compact',
    })
    expect(findSlashCommandPositions(command)).toEqual([{ start: prefix.length, end: prefix.length + 8 }])
    expect(extractAtMentionedFiles(prefix + '@notes.txt')).toEqual(['notes.txt'])
    expect(extractAtMentionedFiles(prefix + '@"项目 notes.txt"')).toEqual(['项目 notes.txt'])
    expect(extractAgentMentions(prefix + '@"reviewer (agent)"')).toEqual(['reviewer'])
    expect(extractMcpResourceMentions(prefix + '@local:notes')).toEqual(['local:notes'])
  }
  for (const prefix of ['a', '看，']) {
    expect(findMidInputSlashCommand(prefix + '/com', prefix.length + 4)).toBeNull()
    expect(extractAtMentionedFiles(prefix + '@notes.txt')).toEqual([])
  }
})
