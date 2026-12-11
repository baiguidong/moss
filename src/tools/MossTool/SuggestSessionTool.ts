import { z } from 'zod/v4'
import { buildTool, type ToolDef } from '../../Tool.js'

const inputSchema = z.strictObject({
  title: z.string().trim().min(1).describe('A short title for the new conversation.'),
  prompt: z.string().trim().min(1).max(1500).describe('A self-contained first message with the goal, relevant files or findings, and completion criteria. The new conversation has no access to this transcript.'),
})
const description = 'Suggest independent follow-up work outside the current request. The user can start it in a new session. Never use this for work the user requested or a step needed to complete it.'

export const SuggestSessionTool = buildTool({
  name: 'suggestSession',
  inputSchema,
  requiresInteractiveMainSession: true,
  maxResultSizeChars: 256,
  async description() { return description },
  async prompt() { return description },
  userFacingName() { return '建议的后续任务' },
  isReadOnly() { return true },
  isConcurrencySafe() { return true },
  async checkPermissions(input) { return { behavior: 'allow', updatedInput: input } },
  renderToolUseMessage() { return null },
  async call(_input, context) {
    if (context.agentId) throw new Error('Suggestions belong to the main conversation.')
    return { data: 'Suggestion displayed. The user decides whether to start the session.' }
  },
  mapToolResultToToolResultBlockParam(content, tool_use_id) {
    return { type: 'tool_result', tool_use_id, content }
  },
} satisfies ToolDef<typeof inputSchema, string>)
