import assert from 'node:assert/strict'
import { test } from 'node:test'
import { filterHistory, historySearchKey } from './historySearch.js'

test('history search matches canonical equivalents and preserves the original entry', () => {
  for (const word of ['été', 'ガガ', '한글']) {
    for (const form of ['NFC', 'NFD'] as const) {
      const display = 'Find-' + word.normalize(form)
      const item = { display, ...historySearchKey(display) }
      const query = word.normalize(form === 'NFC' ? 'NFD' : 'NFC')
      assert.equal(filterHistory([item], '  FIND-' + query + '  ')[0], item)
      assert.equal(item.display, display)
    }
  }
})

test('history search keeps direct matches first and preserves existing subsequences', () => {
  const items = ['ガ-ガ', 'ガガ'.normalize('NFD'), 'ガガ', 'カカ'].map(historySearchKey)
  assert.deepEqual(filterHistory(items, 'ガガ'), [items[1], items[2], items[0]])
  assert.deepEqual(filterHistory(items, 'カカ'), [items[3], items[1]])
  assert.deepEqual(filterHistory(items, 'missing'), [])
  assert.equal(filterHistory(items, '  '), items)
})
