import { describe, expect, spyOn, test } from 'bun:test'
import { getEventListeners } from 'node:events'
import type { ToolUseBlock } from '@anthropic-ai/sdk/resources/index.mjs'
import type { CanUseToolFn } from '../../hooks/useCanUseTool.js'
import type { ToolUseContext } from '../../Tool.js'
import { createAbortController } from '../../utils/abortController.js'
import { StreamingToolExecutor } from './StreamingToolExecutor.js'
import { BashTool } from '../../tools/BashTool/BashTool.js'
import { createAssistantMessage, createUserMessage } from '../../utils/messages.js'
import * as execution from './toolExecution.js'

function createExecutor(parent: AbortController) {
  return new StreamingToolExecutor(
    [],
    (async () => ({ behavior: 'allow' })) as CanUseToolFn,
    { abortController: parent } as ToolUseContext,
  )
}

describe('StreamingToolExecutor abort lifecycle', () => {
  for (const [command, cancels] of [['ls missing', false], ['grep xyz missing', false], ['mkdir existing', true]] as const) {
    test(`failure of ${command} ${cancels ? 'cancels' : 'preserves'} the next call`, async () => {
      const blocks = [command, 'cat note.txt'].map((command, index) => ({
        type: 'tool_use' as const, id: 'call' + index, name: 'Bash', input: { command },
      } as ToolUseBlock))
      const assistant = createAssistantMessage({ content: blocks })
      const runner = spyOn(execution, 'runToolUse').mockImplementation(async function* (block: ToolUseBlock) {
        yield { message: createUserMessage({ content: [{
          type: 'tool_result', tool_use_id: block.id, is_error: block.id === 'call0',
          content: block.id === 'call0' ? 'original error' : 'file content',
        }] }) }
      })
      const executor = new StreamingToolExecutor(
        [BashTool],
        (async () => ({ behavior: 'allow' })) as CanUseToolFn,
        { abortController: createAbortController(), setInProgressToolUseIDs: () => {} } as unknown as ToolUseContext,
      )
      try {
        executor.addTool(blocks[0]!, assistant)
        await new Promise(resolve => setImmediate(resolve))
        executor.addTool(blocks[1]!, assistant)
        const receipts = []
        for await (const update of executor.getRemainingResults()) receipts.push(update.message)
        expect(JSON.stringify(receipts)).toContain('original error')
        expect(JSON.stringify(receipts)).toContain(cancels ? 'Cancelled' : 'file content')
        expect(runner).toHaveBeenCalledTimes(cancels ? 1 : 2)
      } finally {
        runner.mockRestore()
      }
    })
  }

  test('releases its parent abort listener after normal completion', async () => {
    const parent = createAbortController()
    const executor = createExecutor(parent)
    expect(getEventListeners(parent.signal, 'abort')).toHaveLength(1)

    for await (const _ of executor.getRemainingResults()) {
      // No tools were queued.
    }

    expect(getEventListeners(parent.signal, 'abort')).toHaveLength(0)
    expect(parent.signal.aborted).toBe(false)
  })

  test('releases its parent abort listener when discarded', () => {
    const parent = createAbortController()
    const executor = createExecutor(parent)
    expect(getEventListeners(parent.signal, 'abort')).toHaveLength(1)

    executor.discard()

    expect(getEventListeners(parent.signal, 'abort')).toHaveLength(0)
    expect(parent.signal.aborted).toBe(false)
  })
})
