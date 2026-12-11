import { getSearchMessageId } from './shared/session-search-messages.mjs';

function answerIds(history) {
  const ids = new Set();
  const ambiguous = new Set();
  for (const event of history) {
    if (event?.type !== 'assistant' || event.parent_tool_use_id || event.isSidechain) continue;
    const content = event.message?.content ?? event.content;
    if (!(typeof content === 'string' ? content.trim() : Array.isArray(content) && content.some(block => block?.type === 'text' && block.text?.trim()))) continue;
    const id = getSearchMessageId(event);
    if (ids.has(id) && id.startsWith('event:')) ambiguous.add(id);
    ids.add(id);
  }
  for (const id of ambiguous) ids.delete(id);
  return ids;
}

export function createSessionBookmarks(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS session_bookmarks (
    session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    message_id TEXT NOT NULL, added_at INTEGER NOT NULL,
    PRIMARY KEY (session_id, message_id))`);
  const rows = db.prepare('SELECT message_id AS messageId, added_at AS addedAt FROM session_bookmarks WHERE session_id = ? ORDER BY added_at, message_id');
  const add = db.prepare('INSERT INTO session_bookmarks VALUES (?, ?, ?) ON CONFLICT DO NOTHING');
  const remove = db.prepare('DELETE FROM session_bookmarks WHERE session_id = ? AND message_id = ?');
  return {
    list: id => rows.all(id),
    set(sessionId, id, saved, history) {
      if (typeof id !== 'string' || !id || id.length > 256 || typeof saved !== 'boolean') throw new Error('书签参数无效');
      if (saved) {
        if (!answerIds(history).has(id)) throw new Error('原回答已移除或无法唯一定位');
        add.run(sessionId, id, Date.now());
      } else remove.run(sessionId, id);
    },
    copy(source, target, history) {
      const bookmarks = rows.all(source);
      if (!bookmarks.length) return;
      const ids = answerIds(history);
      db.exec('SAVEPOINT copy_session_bookmarks');
      try {
        for (const item of bookmarks) if (ids.has(item.messageId)) add.run(target, item.messageId, item.addedAt);
        db.exec('RELEASE copy_session_bookmarks');
      } catch (error) {
        db.exec('ROLLBACK TO copy_session_bookmarks; RELEASE copy_session_bookmarks');
        throw error;
      }
    },
  };
}
