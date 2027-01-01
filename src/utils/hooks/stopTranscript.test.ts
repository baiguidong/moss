import { expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

test('CLI stop hooks wait for buffered transcript writes only when needed', async () => {
  const source = readFileSync(new URL('../hooks.ts', import.meta.url), 'utf8')
  const start = source.indexOf('export async function* executeStopHooks(')
  const end = source.indexOf('\n/**', start)
  const code = new Bun.Transpiler({ loader: 'ts' }).transformSync(
    source.slice(start, end).replace('export ', '') + '\nglobalThis.run = executeStopHooks',
  )
  for (const mode of ['main', 'subagent', 'disabled', 'cancelled', 'desktop', 'none']) {
    const events: string[] = []
    const scope: any = {
      getSessionId: () => 'test',
      hasHookForEvent: () => mode !== 'none',
      getSessionRuntimeContext: () => mode === 'desktop' ? {} : undefined,
      isSessionPersistenceDisabled: () => mode === 'disabled',
      flushSessionStorage: async () => {
        await Promise.resolve()
        events.push('flushed')
      },
      getAgentTranscriptPath: () => 'agent.jsonl',
      createBaseHookInput: () => ({}),
      randomUUID: () => 'tool',
      executeHooks: async function* ({ hookInput }: { hookInput: { hook_event_name: string } }) {
        events.push(hookInput.hook_event_name)
      },
    }
    runInNewContext(code, scope)
    const signal = mode === 'cancelled' ? AbortSignal.abort() : undefined
    const agent = mode === 'subagent' ? 'test-agent' : undefined
    await scope.run(undefined, signal, 1000, false, agent).next()
    expect(events).toEqual(
      mode === 'none' ? [] :
      mode === 'main' ? ['flushed', 'Stop'] :
      mode === 'subagent' ? ['flushed', 'SubagentStop'] : ['Stop'],
    )
  }
})

test('stop hooks never reuse text from an earlier turn after an empty response', async () => {
  const source = readFileSync(new URL('../hooks.ts', import.meta.url), 'utf8')
  const start = source.indexOf('export async function* executeStopHooks(')
  const code = new Bun.Transpiler({ loader: 'ts' }).transformSync(
    source.slice(start, source.indexOf('\n/**', start)).replace('export ', '') + '\nglobalThis.run = executeStopHooks',
  )
  const replies: (string | undefined)[] = []
  const scope: any = {
    getSessionId: () => 'test',
    hasHookForEvent: () => true,
    getSessionRuntimeContext: () => ({}),
    createBaseHookInput: () => ({}),
    getLastAssistantMessage: (items: any[]) => [...items].reverse().find(x => x.type === 'assistant'),
    extractTextContent: (content: string) => content,
    randomUUID: () => 'tool',
    executeHooks: async function* ({ hookInput }: any) {
      replies.push(hookInput.last_assistant_message)
    },
  }
  runInNewContext(code, scope)
  const history = [{ type: 'assistant', message: { content: 'first' } }, { type: 'user' }]
  for (const tail of [[], [{ type: 'assistant', message: { content: 'second' } }]]) {
    await scope.run(undefined, undefined, 1000, false, undefined, undefined, history.concat(tail)).next()
  }
  expect(replies).toEqual([undefined, 'second'])
})
