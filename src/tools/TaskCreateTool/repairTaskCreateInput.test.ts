import { expect, test } from 'bun:test'
import { repairTaskCreateInput, taskCreateValidationHint } from './repairTaskCreateInput.js'

test('unwraps one task and preserves the first unambiguous title and metadata', () => {
  const task = { title: 'first', name: 'second', content: 'detail', active_form: 'Working', metadata: { label: 'blue' } }
  const input = { task, owner: 'not an assignment' }
  expect(repairTaskCreateInput(input)).toEqual({
    subject: 'first', description: 'detail', activeForm: 'Working', metadata: { label: 'blue' },
  })
  expect(input.task).toBe(task)
  expect(task.name).toBe('second')
})

test('derives a subject from the first line with a Unicode-aware length limit', () => {
  const prefix = '🪴'.repeat(80)
  const description = prefix + 'end\nsecond line'
  expect(repairTaskCreateInput({ task: description })).toEqual({ subject: prefix, description })
  const word = 'a'.repeat(55)
  expect(repairTaskCreateInput({ content: word + ' ' + word })?.subject).toBe(word)
  expect(repairTaskCreateInput({ subject: 'unchanged', content: 'body', metadata: [], activeForm: false }))
    .toEqual({ subject: 'unchanged', description: 'body' })
})

test('keeps incomplete inputs invalid and distinguishes batches from delegated work', () => {
  for (const wrapped of [{ todos: [] }, { tasks: ['one'] }]) {
    expect(repairTaskCreateInput({ task: wrapped })).toBeUndefined()
    expect(taskCreateValidationHint({ task: wrapped })).toContain('ONE task per call')
  }
  expect(repairTaskCreateInput({ prompt: 'delegate', title: 'not a TaskCreate' })).toBeUndefined()
  expect(taskCreateValidationHint({ prompt: 'delegate' })).toContain('Agent tool')
  expect(repairTaskCreateInput({ subject: '', content: 'body', status: 'completed' }))
    .toEqual({ subject: '', description: 'body', status: 'completed' })
  expect(taskCreateValidationHint(null)).toBeUndefined()
})
