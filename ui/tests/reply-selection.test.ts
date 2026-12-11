import { expect, test } from 'bun:test';
import { appendReplyQuote, formatReplyQuote } from '../src/renderer-react/components/chat/reply-selection';

test('quoted prose preserves Chinese, indentation and paragraph breaks', () => {
  expect(formatReplyQuote('\r\n进展\u00a0一\r\n\r\n  下一步  ')).toBe('> 进展 一\n>\n>   下一步');
  expect(formatReplyQuote(' \n')).toBe('');
});
test('multiline code uses a longer fence and drafts retain existing text', () => {
  expect(formatReplyQuote('x\n```', 'md')).toBe('> ````md\n> x\n> ```\n> ````');
  expect(appendReplyQuote('草稿', '> 引文')).toBe('草稿\n\n> 引文\n');
});
