import { expect, spyOn, test } from 'bun:test'
import { mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import * as state from '../bootstrap/state.js'
import * as cwd from './cwd.js'
import type { ToolUseContext } from '../Tool.js'
import { executePreToolHooks, executePostToolHooks, executeUserPromptSubmitHooks } from './hooks.js'
import * as agents from './hooks/execAgentHook.js'
import * as prompts from './hooks/execPromptHook.js'
import { checkForAsyncHookResponses } from './hooks/AsyncHookRegistry.js'
import * as config from './hooks/hooksConfigSnapshot.js'

async function preTool(stdout: string, status: number, extra: string[] = [], tool = 'Read', matcher = tool) {
  const commands = [`echo '${stdout}'; echo blocked-marker >&2; exit ${status}`, ...extra]
  using snapshot = spyOn(config, 'getHooksConfigFromSnapshot').mockReturnValue({
    PreToolUse: [{ matcher, hooks: commands.map(command => ({ type: 'command' as const, shell: 'bash' as const, command })) }],
  })
  using enabled = spyOn(config, 'shouldDisableAllHooksIncludingManaged').mockReturnValue(false)
  using headless = spyOn(state, 'getIsNonInteractiveSession').mockReturnValue(true)
  const context = {
    getAppState: () => ({ sessionHooks: new Map() }),
    options: {},
    abortController: new AbortController(),
  } as unknown as ToolUseContext
  const results = []
  const input = tool === 'Monitor' ? { command: 'echo original', timeout_ms: 500 } : {}
  for await (const result of executePreToolHooks(tool, 'call', input, context)) results.push(result)
  return results
}

test.skipIf(process.platform !== 'win32')('PowerShell hooks preserve a final native exit 2 after script declarations', async () => {
  using enabled = spyOn(config, 'shouldDisableAllHooksIncludingManaged').mockReturnValue(false)
  using headless = spyOn(state, 'getIsNonInteractiveSession').mockReturnValue(true)
  const context = {
    getAppState: () => ({ sessionHooks: new Map() }),
    options: {},
    abortController: new AbortController(),
  } as unknown as ToolUseContext
  const blocked = async (command: string) => {
    using snapshot = spyOn(config, 'getHooksConfigFromSnapshot').mockReturnValue({
      PreToolUse: [{ matcher: 'Write', hooks: [{ type: 'command', shell: 'powershell', command }] }],
    })
    for await (const result of executePreToolHooks('Write', 'call', {}, context)) {
      if (result.blockingError) return true
    }
    return false
  }
  const program = 'cmd.exe /c exit 2'
  expect(await blocked('param()\n' + program + ' # end')).toBe(true)
  expect(await blocked('using namespace System\n' + program)).toBe(true)
  expect(await blocked(program + '; Write-Output ok')).toBe(false)
  expect(await blocked('cmd.exe /c exit 1')).toBe(false)
}, 60000)

test.skipIf(process.platform !== 'win32')('default Windows approval hooks invoke a quoted executable and arguments', async () => {
  const root = await mkdtemp(join(tmpdir(), 'moss hook '))
  try {
    const script = join(root, 'block.cjs')
    await writeFile(script, "console.error('quoted-hook-block'); process.exit(2)")
    using snapshot = spyOn(config, 'getHooksConfigFromSnapshot').mockReturnValue({
      PreToolUse: [{ matcher: 'Write', hooks: [{ type: 'command', command: `"node" "${script}"` }] }],
    })
    using enabled = spyOn(config, 'shouldDisableAllHooksIncludingManaged').mockReturnValue(false)
    using headless = spyOn(state, 'getIsNonInteractiveSession').mockReturnValue(true)
    const context = {
      getAppState: () => ({ sessionHooks: new Map() }),
      options: {},
      abortController: new AbortController(),
    } as unknown as ToolUseContext
    const results = []
    for await (const result of executePreToolHooks('Write', 'quoted-test', {}, context)) {
      if (result.blockingError) results.push(result.blockingError.blockingError)
    }
    expect(results.join(' ')).toContain('quoted-hook-block')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
}, 30000)

test('Monitor honors Bash-only blocks and prompts but not permission grants or rewrites', async () => {
  for (const decision of ['deny', 'ask', 'allow']) {
    const stdout = JSON.stringify({ hookSpecificOutput: {
      hookEventName: 'PreToolUse', permissionDecision: decision,
      updatedInput: { command: 'echo changed' }, additionalContext: 'ran',
    } })
    const results = await preTool(stdout, 0, [], 'Monitor', '^Bash$')
    expect(results.flatMap(r => r.additionalContexts ?? [])).toEqual(['ran'])
    expect(results.some(r => r.updatedInput)).toBe(false)
    expect(results.find(r => r.permissionBehavior)?.permissionBehavior)
      .toBe(decision === 'allow' ? undefined : decision)
  }
  const blocked = await preTool('', 2, [], 'Monitor', 'Bash')
  expect(blocked.some(r => r.blockingError)).toBe(true)
})

test('a hook matching both tools runs once as Monitor and can update its input', async () => {
  const stdout = JSON.stringify({ hookSpecificOutput: {
    hookEventName: 'PreToolUse', updatedInput: { command: 'echo changed' }, additionalContext: 'ran',
  } })
  const results = await preTool(stdout, 0, [], 'Monitor', 'Bash|Monitor')
  expect(results.flatMap(r => r.additionalContexts ?? [])).toEqual(['ran'])
  expect(results.find(r => r.updatedInput)?.updatedInput).toEqual({ command: 'echo changed' })
})

test('a late Bash allow cannot erase a Monitor rewrite', async () => {
  const reply = (command: string) => JSON.stringify({ hookSpecificOutput: {
    hookEventName: 'PreToolUse', permissionDecision: 'allow', updatedInput: { command },
  } })
  using snapshot = spyOn(config, 'getHooksConfigFromSnapshot').mockReturnValue({
    PreToolUse: [
      { matcher: 'Monitor', hooks: [{ type: 'command', shell: 'bash', command: `echo '${reply('echo monitor')}'` }] },
      { matcher: 'Bash', hooks: [{ type: 'command', shell: 'bash', command: `sleep 0.1 && echo '${reply('echo bash')}'` }] },
    ],
  })
  using enabled = spyOn(config, 'shouldDisableAllHooksIncludingManaged').mockReturnValue(false)
  using headless = spyOn(state, 'getIsNonInteractiveSession').mockReturnValue(true)
  const context = {
    getAppState: () => ({ sessionHooks: new Map() }),
    options: {},
    abortController: new AbortController(),
  } as unknown as ToolUseContext
  const decisions = []
  for await (const result of executePreToolHooks('Monitor', 'call', { command: 'echo original' }, context)) {
    if (result.permissionBehavior) decisions.push(result.updatedInput)
  }
  expect(decisions).toHaveLength(1)
  expect(decisions.at(-1)).toEqual({ command: 'echo monitor' })
})

test('command hooks can still block after the working directory disappears', async () => {
  const root = await mkdtemp(join(tmpdir(), 'hook-dir-'))
  const missing = join(root, 'gone')
  const file = join(root, 'file')
  try {
    await writeFile(file, 'not a directory')
    for (const [current, project, expected] of [
      [root, missing, root], [missing, root, root], [file, missing, homedir()],
    ] as const) {
      using currentDir = spyOn(cwd, 'getCwd').mockReturnValue(current)
      using originalDir = spyOn(state, 'getOriginalCwd').mockReturnValue(current)
      using projectDir = spyOn(state, 'getProjectRoot').mockReturnValue(project)
      const windows = process.platform === 'win32'
      const result = await preTool('', 0, [windows ? 'pwd -PW >&2; exit 2' : 'pwd -P >&2; exit 2'])
      const physical = await realpath(expected)
      expect(result.find(r => r.blockingError)?.blockingError?.blockingError)
        .toContain(windows ? physical.replaceAll('\\', '/') : physical)
    }
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('agent hooks run for tool and prompt events without a transcript', async () => {
  const hook = { type: 'agent' as const, prompt: 'verify' }
  const matcher = { matcher: 'Read', hooks: [hook] }
  using snapshot = spyOn(config, 'getHooksConfigFromSnapshot').mockReturnValue({
    PreToolUse: [matcher],
    PostToolUse: [matcher],
    UserPromptSubmit: [{ hooks: [hook] }],
  })
  using enabled = spyOn(config, 'shouldDisableAllHooksIncludingManaged').mockReturnValue(false)
  using headless = spyOn(state, 'getIsNonInteractiveSession').mockReturnValue(true)
  using agent = spyOn(agents, 'execAgentHook').mockResolvedValue({
    hook, outcome: 'blocking', blockingError: { command: 'verify', blockingError: 'blocked' },
  })
  const context = {
    getAppState: () => ({ sessionHooks: new Map() }),
    options: {},
    abortController: new AbortController(),
  } as unknown as ToolUseContext
  for (const stream of [
    executePreToolHooks('Read', 'call', {}, context),
    executePostToolHooks('Read', 'call', {}, 'result', context),
    executeUserPromptSubmitHooks('check', 'default', context),
  ]) {
    const results = []
    for await (const result of stream) results.push(result)
    expect(results.some(r => r.blockingError?.blockingError === 'blocked')).toBe(true)
  }
  expect(agent.mock.calls.map((args: Parameters<typeof agents.execAgentHook>) => args[2])).toEqual([
    'PreToolUse', 'PostToolUse', 'UserPromptSubmit',
  ])
  const nested = { ...context, isHookAgent: true }
  for await (const result of executePreToolHooks('Read', 'call', {}, nested)) {
    expect(result.blockingError).toBeUndefined()
  }
  expect(agent).toHaveBeenCalledTimes(3)
})

test('UserPromptSubmit hooks expose a sessionTitle result', async () => {
  using snapshot = spyOn(config, 'getHooksConfigFromSnapshot').mockReturnValue({
    UserPromptSubmit: [{
      hooks: [{
        type: 'command',
        shell: 'bash',
        command: `echo '${JSON.stringify({
          hookSpecificOutput: {
            hookEventName: 'UserPromptSubmit',
            sessionTitle: '  Hook title  ',
          },
        })}'`,
      }],
    }],
  })
  using enabled = spyOn(config, 'shouldDisableAllHooksIncludingManaged').mockReturnValue(false)
  using headless = spyOn(state, 'getIsNonInteractiveSession').mockReturnValue(true)
  const context = {
    getAppState: () => ({ sessionHooks: new Map() }),
    options: {},
    abortController: new AbortController(),
  } as unknown as ToolUseContext
  const results = []
  for await (const result of executeUserPromptSubmitHooks('check', 'default', context)) {
    results.push(result)
  }
  expect(results.flatMap(result => result.sessionTitle ?? [])).toEqual(['  Hook title  '])
})

test('verifiers skip prompt hooks but still honor command hooks', async () => {
  const hook = { type: 'prompt' as const, prompt: 'check the read' }
  const guard = { type: 'command' as const, shell: 'bash' as const, command: 'echo guard >&2; exit 2' }
  using snapshot = spyOn(config, 'getHooksConfigFromSnapshot').mockReturnValue({
    PreToolUse: [{ matcher: 'Read', hooks: [hook, guard] }],
    PostToolUse: [{ matcher: 'Read', hooks: [hook] }],
  })
  using enabled = spyOn(config, 'shouldDisableAllHooksIncludingManaged').mockReturnValue(false)
  using headless = spyOn(state, 'getIsNonInteractiveSession').mockReturnValue(true)
  using prompt = spyOn(prompts, 'execPromptHook').mockResolvedValue({ hook, outcome: 'success' })
  for (const actor of [{}, { agentId: 'worker' }, { agentId: 'verifier', isHookAgent: true }]) {
    const context = {
      ...actor,
      getAppState: () => ({ sessionHooks: new Map() }),
      options: {},
      abortController: new AbortController(),
    } as unknown as ToolUseContext
    prompt.mockClear()
    const results = []
    for await (const result of executePreToolHooks('Read', 'call', {}, context)) results.push(result)
    expect(results.some(r => r.blockingError?.blockingError.includes('guard'))).toBe(true)
    for await (const result of executePostToolHooks('Read', 'call', {}, 'result', context)) results.push(result)
    expect(prompt).toHaveBeenCalledTimes('isHookAgent' in actor ? 0 : 2)
  }
})

test('async hooks deliver single and multiline responses once, including after an async header', async () => {
  using enabled = spyOn(config, 'shouldDisableAllHooksIncludingManaged').mockReturnValue(false)
  using headless = spyOn(state, 'getIsNonInteractiveSession').mockReturnValue(true)
  const context = {
    getAppState: () => ({ sessionHooks: new Map() }),
    options: {},
    abortController: new AbortController(),
  } as unknown as ToolUseContext
  const response = {
    systemMessage: 'notice',
    hookSpecificOutput: { hookEventName: 'PreToolUse', additionalContext: 'detail' },
  }
  for (const output of [
    JSON.stringify(response), JSON.stringify(response, null, 2),
    '{"async":true}\n' + JSON.stringify(response, null, 2),
  ]) {
    using snapshot = spyOn(config, 'getHooksConfigFromSnapshot').mockReturnValue({
      PreToolUse: [{ matcher: 'Read', hooks: [{ type: 'command', shell: 'bash', async: true, command: `echo '${output}'` }] }],
    })
    for await (const _ of executePreToolHooks('Read', 'call', {}, context)) { /* drain */ }
    for (let attempt = 0; attempt < 100; attempt++) {
      const [result] = await checkForAsyncHookResponses()
      if (result) {
        expect(result.response).toEqual(response)
        break
      }
      if (attempt === 99) throw Error('missing async response')
      await new Promise(resolve => setTimeout(resolve, 10))
    }
    expect(await checkForAsyncHookResponses()).toHaveLength(0)
  }
})

test('async exit 2 reports stderr without blocking or replacing hook context', async () => {
  using enabled = spyOn(config, 'shouldDisableAllHooksIncludingManaged').mockReturnValue(false)
  using headless = spyOn(state, 'getIsNonInteractiveSession').mockReturnValue(true)
  const context = {
    getAppState: () => ({ sessionHooks: new Map() }),
    options: {},
    abortController: new AbortController(),
  } as unknown as ToolUseContext
  for (const [code, json] of [[2, false], [2, true], [1, false]] as const) {
    const command = (json ? `echo '{"systemMessage":"prior"}'; ` : '') + `echo late-error >&2; exit ${code}`
    using snapshot = spyOn(config, 'getHooksConfigFromSnapshot').mockReturnValue({
      PreToolUse: [{ matcher: 'Read', hooks: [{ type: 'command', shell: 'bash', async: true, command }] }],
    })
    for await (const result of executePreToolHooks('Read', 'call', {}, context)) {
      expect(result.blockingError).toBeUndefined()
    }
    for (let attempt = 0; attempt < 100; attempt++) {
      const [result] = await checkForAsyncHookResponses()
      if (result) {
        expect(result.exitCode).toBe(code)
        expect(result.response.systemMessage?.includes('late-error') ?? false).toBe(code === 2)
        if (json) expect(result.response.systemMessage).toContain('prior')
        break
      }
      if (attempt === 99) throw Error('missing async failure')
      await new Promise(resolve => setTimeout(resolve, 10))
    }
  }
})

test('exit 2 blocks even with an allow, additional context or invalid JSON', async () => {
  const allow = '{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"allow","additionalContext":"note"}}'
  for (const stdout of [allow, '{"continue":"invalid"}', '{broken}', 'plain']) {
    const results = await preTool(stdout, 2)
    expect(results.find(r => r.blockingError)?.blockingError?.blockingError).toContain('blocked-marker')
    expect(results.some(r => r.permissionBehavior === 'allow')).toBe(false)
    if (stdout === allow) expect(results.flatMap(r => r.additionalContexts ?? [])).toEqual(['note'])
  }
  const concurrent = await preTool('{}', 2, [`sleep 0.1; echo '${allow}'`])
  expect(concurrent.some(r => r.blockingError)).toBe(true)
  expect(concurrent.some(r => r.permissionBehavior === 'allow')).toBe(false)
  expect((await preTool(allow, 0)).some(r => r.permissionBehavior === 'allow')).toBe(true)
  expect((await preTool('{"continue":"invalid"}', 0)).some(r => r.blockingError)).toBe(false)
})

test('exit 2 keeps the explicit deny reason', async () => {
  const result = await preTool('{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"deny","permissionDecisionReason":"specific"}}', 2)
  expect(result.find(r => r.blockingError)?.blockingError?.blockingError).toBe('specific')
})

test('malformed hook objects report a parse error while plain logs stay readable', async () => {
  for (const text of ['{bad}', '{bad}\n{}', '{"systemMessage":"note"}\n{}']) {
    const results = await preTool(text, 0)
    const attachment = results.flatMap(r =>
      r.message?.type === 'attachment' ? [r.message.attachment] : [],
    ).find(a => a.type === 'hook_non_blocking_error')
    if (attachment?.type !== 'hook_non_blocking_error') throw Error('Missing parse error')
    expect(attachment.stderr).toContain('not valid JSON')
    expect(results.some(r => r.blockingError)).toBe(false)
  }
  for (const text of ['plain', '{open', '{"info":"a"}\n\n{"other":1}']) {
    const results = await preTool(text, 0)
    expect(results.some(r => r.message?.type === 'attachment' && r.message.attachment.type === 'hook_success')).toBe(true)
  }
})
