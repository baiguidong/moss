// Match shouldSkipPersistence in the local Agent. Desktop history is separate.
export function isTranscriptSavingOff(record, env = process.env) {
  return record.agentMode !== 'remote-direct' &&
    /^(1|true|yes|on)$/i.test(env.CLAUDE_CODE_SKIP_PROMPT_HISTORY?.trim() ?? '');
}

function saveProblem(label, error) {
  const detail = error?.message || String(error);
  if (/ENOSPC|EDQUOT|disk is full|SQLITE_FULL/i.test(detail)) return `${label}未保存。请释放磁盘空间后重试。`;
  if (/EACCES|EPERM|EROFS|readonly|read-only/i.test(detail)) return `${label}未保存。请检查本地数据目录的写入权限后重试。`;
  return `${label}未保存。${detail}`;
}

export function createSessionSaveNotices(emitMeta) {
  function update(record, key, label, error) {
    if (record.deleted || record.agentMode === 'remote-direct') return;
    const notice = error ? saveProblem(label, error) : null;
    if ((record[key] || null) === notice) return;
    record[key] = notice;
    emitMeta(record);
  }
  return {
    onSaveState(record, label, error) {
      update(record, 'desktopSaveNotice', label, error);
    },
    transcriptListener(record) {
      return (error, retry, discard) => {
        if (record.discardedTranscript) { void discard?.(); return; }
        record.discardTranscriptSave = discard;
        record.retryTranscriptSave = retry;
        update(record, 'transcriptSaveNotice', 'Agent 会话记录', error);
      };
    },
  };
}
