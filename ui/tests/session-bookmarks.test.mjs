import assert from 'node:assert/strict';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { createSessionBookmarks } from '../src/session-bookmarks.mjs';
import { getSearchMessageId } from '../src/shared/session-search-messages.mjs';
const answer = (uuid, text = 'same') => ({ type: 'assistant', uuid, message: { content: [{ type: 'text', text }] } });
test('bookmarks retain distinct identical responses, fork independently and survive rewind', () => {
  const db = new DatabaseSync(':memory:');
  try {
    db.exec("CREATE TABLE sessions (id TEXT PRIMARY KEY); INSERT INTO sessions VALUES ('a'),('b')");
    const store = createSessionBookmarks(db);
    const history = [answer('one'), answer('two')];
    store.set('a','one',true,history); store.set('a','two',true,history); store.set('a','one',true,history);
    assert.deepEqual(store.list('a').map(item => item.messageId), ['one','two']);
    store.copy('a','b',[answer('one')]);
    assert.deepEqual(store.list('b').map(item => item.messageId), ['one']);
    store.set('b','one',false,[]); assert.equal(store.list('a').length,2);
    const legacy = answer(undefined);
    assert.throws(() => store.set('a',getSearchMessageId(legacy),true,[legacy,legacy]));
    assert.throws(() => store.set('a','other',true,history));
    assert.throws(() => store.set('a','side',true,[{ ...answer('side'), isSidechain:true }]));
    store.set('a','two',false,[]); assert.equal(store.list('a').length,1);
    db.exec("DELETE FROM sessions WHERE id='a'"); assert.deepEqual(store.list('a'),[]);
  } finally { db.close(); }
});
