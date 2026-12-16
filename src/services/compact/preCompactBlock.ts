import type { ToolUseContext } from '../../Tool.js'

export class PreCompactBlock extends Error {}

export function checkPreCompactBlock(
  result: { blockedBy?: string },
  context: Pick<ToolUseContext, 'addNotification'>,
): void {
  if (!result.blockedBy) return
  context.addNotification?.({
    key: 'compaction-blocked-by-hook',
    text: 'Compaction blocked by PreCompact hook',
    priority: 'immediate',
    color: 'warning',
  })
  throw new PreCompactBlock('Compaction blocked by PreCompact hook: ' + result.blockedBy)
}
