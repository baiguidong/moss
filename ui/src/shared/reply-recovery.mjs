import { describesUnavailableModel } from '../../../shared/model-unavailable.mjs';

function recoveryAction(event) {
  if (!event.isApiErrorMessage && event.message?.model !== '<synthetic>') return null;
  if (event.error === 'model_not_found') return 'model';
  if (event.error === 'server_error' || event.error === 'connection_failed') return 'retry';
  // Older runtimes only recorded the broad error code on synthetic API replies.
  const first = event.message.content?.[0]?.text?.split('\n', 1)[0] ?? '';
  if (event.error === 'unknown' && /^API Error: (?:5\d\d|408)\b/.test(first)) return 'retry';
  const missing = /^API Error: 404 (.+)$/.exec(first);
  if (event.error === 'invalid_request' && missing && describesUnavailableModel(missing[1])) return 'model';
  return null;
}

// Only the most recent top-level conversation turn can be continued.
export function latestReplyRecovery(history) {
  for (let index = (history?.length ?? 0) - 1; index >= 0; index--) {
    const event = history[index];
    if (!event || event.parent_tool_use_id || event.isSidechain) continue;
    if (event.type === 'assistant') {
      if (!event.uuid) return null;
      const action = recoveryAction(event);
      return action ? { id: event.uuid, action } : null;
    }
    if (event.type === 'result' && (event.subtype !== 'success' || event.is_error === false)) return null;
    if (event.type === 'user' || event.type === 'error' || event.type === 'bash_command'
      || event.type === 'system' && (event.recoveredReplyId || event.subtype === 'compact_boundary' || event.subtype === 'local_command')) return null;
  }
  return null;
}

export const continueFailedReply = '上次模型请求失败，请从中断处继续，沿用已经完成的工具结果。这条消息不代表批准新的操作。';
