import { test, expect } from 'bun:test';
import { encodeFileMention, pendingFileMention } from '../src/renderer-react/lib/file-mention';
test('encodes selections for the runtime mention parser', () => {
  for (const [path, token] of [['a.txt','@a.txt'],['预算','@"预算"'],['budget 预算.txt','@"budget 预算.txt"'],['end!','@"end!"'],['a#b',null],['a"b',null]] as const) expect(encodeFileMention(path)).toBe(token);
  expect(encodeFileMention('a b.js','2-4')).toBe('@"a b.js#L2-4"');
});
test('tracks the mention at the caret and lets a quoted directory continue', () => {
  expect(pendingFileMention('看 @bud 保留',6)).toEqual({start:2,query:'bud'});
  expect(pendingFileMention('看 @"my dir/',11)).toEqual({start:2,query:'my dir/'});
  expect(pendingFileMention('a@b',3)).toBeNull();
  for (const boundary of '。、？！') {
    expect(pendingFileMention('看' + boundary + '@bud 保留', 6)).toEqual({ start: 2, query: 'bud' });
  }
  expect(pendingFileMention('看，@bud', 6)).toBeNull();
});
