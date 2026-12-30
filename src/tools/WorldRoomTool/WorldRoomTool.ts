import { z } from 'zod/v4'
import { buildTool, type ToolDef } from '../../Tool.js'

const id = z.string().trim().min(1).max(96)
const name = z.string().trim().min(1).max(32)
const version = z.number().int().nonnegative().describe('Use the version from WorldQuery. Templates have version 0.')
const transform = {
  x: z.number().optional(), z: z.number().optional(),
  angle: z.number().min(-180).max(180).optional(),
  scale: z.number().min(.55).max(1.45).optional(),
  color: z.string().regex(/^#[a-fA-F0-9]{6}$/).optional(),
}
const object = z.strictObject({
  id: z.string().regex(/^(custom|item-[a-z0-9-]{1,48})$/).describe('Keep existing IDs. New objects use item- plus a unique slug.'),
  name: name.optional(),
  support: z.enum(['floor', 'executive', 'table']).optional(),
  ...transform,
  pipe: z.string().min(1).max(18000).optional().describe('Numeric Bob subset. Required for a new object. Omit to keep geometry.'),
})
export const roomOperations = {
  WorldList: z.strictObject({}),
  WorldQuery: z.strictObject({
    roomId: id.optional().describe('Omit to inspect the room attached to this conversation.'),
    objectId: id.optional().describe('Include this object’s source geometry.'),
    geometry: z.boolean().optional().describe('Include mesh bounds captured when opening this room if still current.'),
  }),
  WorldSave: z.strictObject({
    roomId: id, version,
    name: name.optional().describe('Choose a short room name for a new room. Preserve the original on updates unless renaming.'),
    copy: z.boolean().optional().describe('Set only for an explicit request to save a separate copy. Templates always create a room.'),
    layout: z.array(z.strictObject({
      id: z.enum(['executive','library','delivery','board','salon','table']),
      ...transform,
    })).max(6).optional().describe('Only the changed furniture. Positions and angles are offsets from the template.'),
    theme: z.number().int().min(0).max(2).optional(),
    plant: z.number().int().min(0).max(2).optional(),
    items: z.array(object).max(31).optional(),
    remove: z.array(id).max(31).optional().describe('Only IDs of custom objects the user wants removed.'),
  }),
  WorldDelete: z.strictObject({ roomId: id, version, name }),
}

type Operation = keyof typeof roomOperations
export type WorldRoomProvider = (operation: Operation, input: Record<string, unknown>, signal: AbortSignal) => Promise<unknown>

function roomTool<S extends z.ZodObject>(
  provider: WorldRoomProvider, operation: Operation, schema: S, title: string, description: string,
) {
  const readOnly = operation === 'WorldList' || operation === 'WorldQuery'
  return buildTool({
    name: operation,
    requiresInteractiveMainSession: true,
    inputSchema: schema,
    maxResultSizeChars: 60000,
    async description() { return description },
    async prompt() { return description },
    userFacingName() { return title },
    isReadOnly() { return readOnly },
    isConcurrencySafe() { return readOnly },
    async checkPermissions(_input, context) {
      if (!readOnly && context.getAppState().toolPermissionContext.mode === 'plan') {
        return {
          behavior: 'deny' as const, message: '计划模式下只能查看房间。',
          decisionReason: { type: 'mode' as const, mode: 'plan' as const },
        }
      }
      // The host verifies the saved version and collects one-time delete consent.
      return { behavior: 'allow' as const }
    },
    renderToolUseMessage() { return null },
    async call(input, context) {
      if (context.agentId) throw Error('房间工具仅在主会话中可用。')
      return { data: JSON.stringify(await provider(operation, input, context.abortController.signal)) }
    },
    mapToolResultToToolResultBlockParam(data, toolUseID) {
      return { type: 'tool_result' as const, tool_use_id: toolUseID, content: data }
    },
  } satisfies ToolDef<S, string>)
}

export function createWorldRoomTools(provider: WorldRoomProvider) {
  return [
    roomTool(provider, 'WorldList', roomOperations.WorldList, '列出房间',
      'List both built-in Moss World templates and the user’s custom rooms with stable IDs, names and versions.'),
    roomTool(provider, 'WorldQuery', roomOperations.WorldQuery, '查看房间',
      'Inspect the current room or another room by ID, including its template, furniture, dimensions, objects and focused object. Query before saving.'),
    roomTool(provider, 'WorldSave', roomOperations.WorldSave, '保存房间',
      'Save a room or rename it. Supply only changes. Saving a template creates a custom room. Saving a custom room updates it in place. Validate the result and correct any placement error before claiming success.'),
    roomTool(provider, 'WorldDelete', roomOperations.WorldDelete, '删除房间',
      'Request one-time confirmation to delete a specific custom room only when requested. Use its exact name, ID and current version. Never retry a declined deletion.'),
  ] as const
}
