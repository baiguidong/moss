import { randomUUID } from 'crypto'
import type { HookEvent } from 'src/entrypoints/agentSdkTypes.js'
import { queryModelWithoutStreaming } from '../../services/api/claude.js'
import type { ToolUseContext } from '../../Tool.js'
import type { Message } from '../../types/message.js'
import { createAttachmentMessage } from '../attachments.js'
import { createCombinedAbortSignal } from '../combinedAbortSignal.js'
import { logForDebugging } from '../debug.js'
import { errorMessage } from '../errors.js'
import type { HookResult } from '../hooks.js'
import { safeParseJSON } from '../json.js'
import { createUserMessage, extractTextContent } from '../messages.js'
import { getSmallFastModel } from '../model/model.js'
import type { PromptHook } from '../settings/types.js'
import { asSystemPrompt } from '../systemPromptType.js'
import { addArgumentsToPrompt, hookDecisionInstructions, hookResponseSchema } from './hookHelpers.js'

function stopConditionLabel(prompt: string, messages?: Message[]): string {
  if (prompt.length <= 500 || !messages) return prompt
  const previous = `Stop hook feedback:\n[${prompt}]:`
  if (!messages.some(message =>
    message.type === 'user' && message.isMeta &&
    typeof message.message.content === 'string' &&
    message.message.content.startsWith(previous),
  )) return prompt

  // Avoid leaving the leading half of a surrogate pair at the boundary.
  const end = /[\uD800-\uDBFF]/.test(prompt[499]!) ? 499 : 500
  return `${prompt.slice(0, end)}… [+${prompt.length - end} chars]`
}

/**
 * Execute a prompt-based hook using an LLM
 */
export async function execPromptHook(
  hook: PromptHook,
  hookName: string,
  hookEvent: HookEvent,
  jsonInput: string,
  signal: AbortSignal,
  toolUseContext: ToolUseContext,
  messages?: Message[],
  toolUseID?: string,
): Promise<HookResult> {
  // Use provided toolUseID or generate a new one
  const effectiveToolUseID = toolUseID || `hook-${randomUUID()}`
  const isStop = hookEvent === 'Stop' || hookEvent === 'SubagentStop'
  try {
    // Replace $ARGUMENTS with the JSON input
    const processedPrompt = addArgumentsToPrompt(hook.prompt, jsonInput)
    logForDebugging(
      `Hooks: Processing prompt hook with prompt: ${processedPrompt}`,
    )

    // Create user message directly - no need for processUserInput which would
    // trigger UserPromptSubmit hooks and cause infinite recursion
    const userMessage = createUserMessage({ content: processedPrompt })

    // Prepend conversation history if provided
    const messagesToQuery =
      messages && messages.length > 0
        ? [...messages, userMessage]
        : [userMessage]

    logForDebugging(
      `Hooks: Querying model with ${messagesToQuery.length} messages`,
    )

    // Use the configured lightweight model unless the hook overrides it.
    const hookTimeoutMs = hook.timeout ? hook.timeout * 1000 : 30000

    // Combined signal: aborts if either the hook signal or timeout triggers
    const { signal: combinedSignal, cleanup: cleanupSignal } =
      createCombinedAbortSignal(signal, { timeoutMs: hookTimeoutMs })

    try {
      const response = await queryModelWithoutStreaming({
        messages: messagesToQuery,
        systemPrompt: asSystemPrompt([
          `You are evaluating a hook in Moss. ${hookDecisionInstructions(isStop)}
Respond only with a JSON object containing a boolean "ok" and a string "reason".${isStop
  ? ' Include "impossible": true only with ok=false when independent evidence shows the condition cannot be achieved in this session. An incomplete task or a claim of impossibility is insufficient.'
  : ''}`,
        ]),
        thinkingConfig: toolUseContext.options.thinkingConfig ?? { type: 'auto' },
        tools: toolUseContext.options.tools,
        signal: combinedSignal,
        options: {
          async getToolPermissionContext() {
            const appState = toolUseContext.getAppState()
            return appState.toolPermissionContext
          },
          model: hook.model ?? getSmallFastModel(),
          ...(!hook.model && { modelRole: 'fast' as const }),
          toolChoice: undefined,
          isNonInteractiveSession: true,
          hasAppendSystemPrompt: false,
          agents: [],
          querySource: 'hook_prompt',
          effortValue: toolUseContext.getAppState().effortValue,
          mcpTools: [],
          agentId: toolUseContext.agentId,
          outputFormat: {
            type: 'json_schema',
            schema: {
              type: 'object',
              properties: {
                ok: { type: 'boolean' },
                reason: { type: 'string' },
                ...(isStop && { impossible: { type: 'boolean' } }),
              },
              required: ['ok'],
              additionalProperties: false,
            },
          },
        },
      })

      cleanupSignal()

      // Extract text content from response
      const content = extractTextContent(response.message.content)

      // Update response length for spinner display
      toolUseContext.setResponseLength(length => length + content.length)

      const fullResponse = content.trim()
      if (response.isApiErrorMessage) {
        const reason = fullResponse || 'The hook evaluator request failed.'
        logForDebugging(`Hooks: prompt evaluator API error: ${reason}`, { level: 'error' })
        return {
          hook,
          outcome: 'non_blocking_error',
          message: createAttachmentMessage({
            type: 'hook_non_blocking_error',
            hookName,
            toolUseID: effectiveToolUseID,
            hookEvent,
            stderr: reason,
            stdout: '',
            exitCode: 1,
          }),
        }
      }
      logForDebugging(`Hooks: Model response: ${fullResponse}`)

      const json = safeParseJSON(fullResponse)
      if (!json) {
        logForDebugging(
          `Hooks: error parsing response as JSON: ${fullResponse}`,
        )
        return {
          hook,
          outcome: 'non_blocking_error',
          message: createAttachmentMessage({
            type: 'hook_non_blocking_error',
            hookName,
            toolUseID: effectiveToolUseID,
            hookEvent,
            stderr: 'JSON validation failed',
            stdout: fullResponse,
            exitCode: 1,
          }),
        }
      }

      const parsed = hookResponseSchema().safeParse(json)
      if (!parsed.success) {
        logForDebugging(
          `Hooks: model response does not conform to expected schema: ${parsed.error.message}`,
        )
        return {
          hook,
          outcome: 'non_blocking_error',
          message: createAttachmentMessage({
            type: 'hook_non_blocking_error',
            hookName,
            toolUseID: effectiveToolUseID,
            hookEvent,
            stderr: `Schema validation failed: ${parsed.error.message}`,
            stdout: fullResponse,
            exitCode: 1,
          }),
        }
      }

      // Failed to meet condition
      if (!parsed.data.ok) {
        const reason = parsed.data.reason || 'The hook condition has not been met.'
        // Only stopping conditions can be unachievable. Never grant an action
        // because an evaluator could not meet its condition.
        if (isStop && typeof json === 'object' && 'impossible' in json && json.impossible === true) {
          return {
            hook,
            outcome: 'non_blocking_error',
            message: createAttachmentMessage({
              type: 'hook_non_blocking_error',
              hookName,
              toolUseID: effectiveToolUseID,
              hookEvent,
              stderr: reason,
              stdout: '',
              exitCode: 1,
            }),
          }
        }
        logForDebugging(
          `Hooks: Prompt hook condition was not met: ${reason}`,
        )
        return {
          hook,
          outcome: 'blocking',
          blockingError: {
            blockingError: isStop
              ? `[${stopConditionLabel(hook.prompt, messages)}]: ${reason}`
              : `Prompt hook condition was not met: ${reason}`,
            command: hook.prompt,
          },
          ...(!isStop && { preventContinuation: true, stopReason: reason }),
        }
      }

      // Condition was met
      logForDebugging(`Hooks: Prompt hook condition was met`)
      return {
        hook,
        outcome: 'success',
        message: createAttachmentMessage({
          type: 'hook_success',
          hookName,
          toolUseID: effectiveToolUseID,
          hookEvent,
          content: '',
        }),
      }
    } catch (error) {
      cleanupSignal()

      if (combinedSignal.aborted) {
        return {
          hook,
          outcome: 'cancelled',
        }
      }
      throw error
    }
  } catch (error) {
    const errorMsg = errorMessage(error)
    logForDebugging(`Hooks: Prompt hook error: ${errorMsg}`)
    return {
      hook,
      outcome: 'non_blocking_error',
      message: createAttachmentMessage({
        type: 'hook_non_blocking_error',
        hookName,
        toolUseID: effectiveToolUseID,
        hookEvent,
        stderr: `Error executing prompt hook: ${errorMsg}`,
        stdout: '',
        exitCode: 1,
      }),
    }
  }
}
