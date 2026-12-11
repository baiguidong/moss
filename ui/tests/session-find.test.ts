import { test, expect } from 'bun:test';
import { findSessionText } from '../src/renderer-react/lib/session-find';
const msg = (content: string, type = 'assistant_text') => ({ id: 'm', type, content }) as any;
test('literal search crosses inline Markdown boundaries, folds case and preserves offsets', () => {
  const hits = findSessionText([msg('İ **Fo**O foo 中文.*')], 'foo');
  expect(hits.map(h => [h.start, h.end])).toEqual([[2, 5], [6, 9]]);
  expect(findSessionText([msg('中文.* 中文')], '.*')).toHaveLength(1);
  expect(findSessionText([msg('中文.* 中文')], '中')).toHaveLength(2);
});
test('matches searchable bodies, code and GFM text with the release limit', () => {
  expect(findSessionText([msg('| a | b |\n|---|---|\n|~~old~~|new|')], 'old')).toHaveLength(1);
  expect(findSessionText([msg('```js\nabc\n```')], 'abc')).toHaveLength(1);
  expect(findSessionText([msg('raw **x**', 'user_text')], '**')).toHaveLength(2);
  expect(findSessionText([msg('x', 'thinking')], 'x')).toHaveLength(0);
  expect(findSessionText([msg('x'.repeat(10010), 'user_text')], 'x')).toHaveLength(10000);
});
