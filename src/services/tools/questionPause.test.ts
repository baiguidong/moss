import { expect, spyOn, test } from 'bun:test'
import type { ToolUseBlock } from '@anthropic-ai/sdk/resources/index.mjs'
import { z } from 'zod/v4'
import type { ToolUseContext, Tools } from '../../Tool.js'
import { createAssistantMessage, createUserMessage } from '../../utils/messages.js'
import { StreamingToolExecutor } from './StreamingToolExecutor.js'
import { runTools } from './toolOrchestration.js'
import * as execution from './toolExecution.js'

for (const streaming of [false, true]) {
  for (const denied of [false, true]) {
    test(`question result controls queued work (streaming=${streaming}, denied=${denied})`, async () => {
      const blocks: ToolUseBlock[] = ['AskUserQuestion','Read','Write'].map(name => ({ type:'tool_use', id:name, name, input:{} } as ToolUseBlock))
      const assistant = createAssistantMessage({ content:blocks })
      const started: string[] = []
      const runner = spyOn(execution, 'runToolUse').mockImplementation(async function* (block) {
        started.push(block.name)
        await Promise.resolve()
        yield { message:createUserMessage({content:[{type:'tool_result',tool_use_id:block.id,
          content:'fixture',is_error:block.name === 'AskUserQuestion' && denied}]}) }
      })
      const tools = blocks.map(block => ({ name:block.name,inputSchema:z.object({}),isConcurrencySafe:()=>block.name !== 'Write' })) as unknown as Tools
      const context = { options:{tools},abortController:new AbortController(),setInProgressToolUseIDs:()=>{} } as unknown as ToolUseContext
      const permit = async () => ({behavior:'allow' as const,updatedInput:{}})
      try {
        const executor = new StreamingToolExecutor(tools,permit,context)
        if (streaming) for (const block of blocks) executor.addTool(block,assistant)
        else executor.discard()
        const source = streaming ? executor.getRemainingResults() : runTools(blocks,[assistant],permit,context)
        const receipts = []
        for await (const update of source) if (update.message?.type === 'user') receipts.push(update.message)
        expect(receipts).toHaveLength(3)
        expect(started).toEqual(denied ? ['AskUserQuestion','Read','Write'] : ['AskUserQuestion','Read'])
        if (!denied) expect(JSON.stringify(receipts)).toContain('the turn paused before this call ran')
      } finally { runner.mockRestore() }
    })
  }
}
