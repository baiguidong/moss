import { expect, test } from 'bun:test'
import { normalizeToolInput } from '../../utils/api.js'
import { AskUserQuestionTool } from './AskUserQuestionTool.js'

test('model-provided answers and notes never stand in for a user reply', () => {
  const questions = [{ header: 'Choice', question: 'Next?', multiSelect: true,
    options: ['A', 'B'].map(label => ({ label, description: label })) }]
  const prompt = { questions, metadata: { source: 'fixture' } }
  const input = { ...prompt, answers: { 'Next?': 'A' }, annotations: { 'Next?': { notes: 'Go' } } }
  expect(normalizeToolInput(AskUserQuestionTool, input)).toEqual(prompt)
  expect(input.answers).toEqual({ 'Next?': 'A' })
  const { content } = AskUserQuestionTool.mapToolResultToToolResultBlockParam({
    questions, answers: {},
  }, 'tool-id')
  expect(content).toBe('The user did not answer the questions.')
})

test('selected options can continue, while custom answers or notes determine what to do next', () => {
  const questions = [{ header: 'Choice', question: 'Next?', multiSelect: true,
    options: ['A', 'B'].map(label => ({ label, description: label })) }]
  for (const [answer, notes, free] of [
    ['B', '', false], ['A, B', '', false], ['C', '', true], ['A, C', '', true],
    ['先等我确认，只解释，不要执行。', '', true], ['B', 'Please wait', true],
  ] as const) {
    const { content } = AskUserQuestionTool.mapToolResultToToolResultBlockParam({
      questions, answers: { 'Next?': answer }, annotations: { 'Next?': { notes } },
    }, 'tool-id')
    expect(content).toContain(answer)
    expect(content).toContain(free ? 'that you not proceed' : 'You can now continue')
    if (notes) expect(content).toContain(notes)
  }
})
