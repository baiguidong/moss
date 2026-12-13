import { z } from 'zod/v4'
import { buildTool, type ToolDef, type MossEditorInfo } from '../../Tool.js'
import { FileReadTool } from '../FileReadTool/FileReadTool.js'
import { getAskRuleForTool, getDenyRuleForTool } from '../../utils/permissions/permissions.js'

const schema = z.strictObject({})
const description = 'List local files open in this conversation’s desktop previews, including active and unsaved state. Use Read separately for file content.'
export const OpenEditorsTool = buildTool({
  name: 'getOpenEditors', inputSchema: schema, requiresInteractiveMainSession: true, maxResultSizeChars: 40000,
  async description() { return description },
  async prompt() { return description },
  userFacingName() { return '打开的文件' },
  isReadOnly() { return true },
  isConcurrencySafe() { return true },
  async checkPermissions(input) { return {behavior:'allow',updatedInput:input} },
  renderToolUseMessage() { return null },
  async call(_input, context) {
    if (context.agentId || !context.emitAppEvent) throw new Error('仅本地主会话可查看打开的文件。')
    const policy = context.getAppState().toolPermissionContext
    const files: MossEditorInfo[] = []
    const response = await context.emitAppEvent({type:'open_editors'})
    if (!response.ok) throw new Error(response.error)
    if (!getDenyRuleForTool(policy, FileReadTool) && !getAskRuleForTool(policy, FileReadTool)) {
      for (const file of response.editors ?? []) {
        const permission = await FileReadTool.checkPermissions({file_path:file.path}, context)
        if (permission.behavior === 'allow') files.push(file)
      }
    }
    return {data:{files}}
  },
  mapToolResultToToolResultBlockParam(data, tool_use_id) {
    return {type:'tool_result',tool_use_id,content:JSON.stringify(data)}
  },
} satisfies ToolDef<typeof schema, {files:MossEditorInfo[]}>)
