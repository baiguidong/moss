import { expect, test } from 'bun:test'
import { normalizeToolInput } from '../../utils/api.js'
import { zodToJsonSchema } from '../../utils/zodToJsonSchema.js'
import { _sdkOutputSchema, AskUserQuestionTool } from './AskUserQuestionTool.js'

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

test('SDK answer arrays retain option boundaries and only listed choices allow continuation', () => {
  const question = { header: 'Choice', question: 'Next?', multiSelect: true,
    options: ['A', 'B', 'X, Y'].map(label => ({ label, description: label })) }
  const schema = AskUserQuestionTool.inputSchema
  expect(zodToJsonSchema(schema)).toMatchObject({
    properties: { answers: { additionalProperties: { type: 'string' } } },
  })
  for (const [answer, multiSelect, free] of [
    [['A', 'B'], true, false], [['X, Y'], true, false], [['A, B'], true, true],
    [['A', 'Wait'], true, true], [[], true, true], [['A'], false, true],
  ] as const) {
    const answers = { 'Next?': [...answer] }
    const input = schema.parse({ questions: [{ ...question, multiSelect }], answers })
    expect(input.answers).toEqual(answers)
    const data = _sdkOutputSchema().parse(input)
    const { content } = AskUserQuestionTool.mapToolResultToToolResultBlockParam(data, 'tool-id')
    expect(content).toContain(`"Next?"="${answer.join(',')}"`)
    expect(content).toContain(free ? 'that you not proceed' : 'You can now continue')
  }
  for (const invalid of [42, [2, 'A'], null]) {
    expect(schema.safeParse({ questions: [question], answers: { 'Next?': invalid } }).success).toBe(false)
  }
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
