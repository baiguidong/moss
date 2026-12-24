import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { resolveDocumentHref } from '../src/renderer-react/lib/markdown-links';
import { distinctTabLabels } from '../src/renderer-react/components/presentation/content-tabs';
import { logLines, calendarEvents } from '../src/renderer-react/components/preview/viewers/RecordViewer';
import { readingPositions } from '../src/renderer-react/components/preview/viewers/reading-position';
import { normalizeCodeLanguage } from '../src/renderer-react/components/structured/structured-renderer-registry';
import { MarkdownViewer } from '../src/renderer-react/components/preview/viewers/MarkdownViewer';

test('document references use their own directory and leave anchors and web URLs alone', () => {
  const resolve = (href: string) => resolveDocumentHref('/港区/班次/说明.md', href);
  expect(resolve('./事件.tsv')).toBe('/港区/班次/事件.tsv');
  expect(resolve('../a%20b.csv')).toBe('/港区/a%20b.csv');
  expect(resolve('#小节')).toBe('#小节');
  expect(resolve('https://example.org')).toBe('https://example.org');
  expect(resolve('./a%2fb.txt')).toBe('');
  expect(resolve('../../../a.txt')).toBe('');
  expect(resolveDocumentHref('C:\\work\\folder\\a.md', '../b.csv')).toBe('C:/work/b.csv');
});

test('preview Markdown uses the same scrollable tables as the transcript', () => {
  const html = renderToStaticMarkup(<MarkdownViewer filePath="/demo/index.md" content={"[open](row.csv)\n\n|编号|单量|\n|---|---:|\n|A|2|"} />);
  expect(html).toContain('href="/demo/row.csv"');
  expect(html).toContain('markdown-table');
  expect(html).toContain('text-align:right');
  expect(normalizeCodeLanguage('jsonc')).toBe('jsonc');
});

test('only duplicate names need directory labels, including nested duplicates', () => {
  const labels = distinctTabLabels([
    { id: '1', title: 'a.md', path: '/east/day/a.md' },
    { id: '2', title: 'a.md', path: '/west/day/a.md' },
    { id: '3', title: 'b.md', path: '/east/b.md' },
  ]);
  expect(labels.get('1')).toBe('a.md · east/day');
  expect(labels.get('2')).toBe('a.md · west/day');
  expect(labels.has('3')).toBe(false);
});

test('a bad log row leaves subsequent records and source line numbers intact', () => {
  const rows = logLines('{"message":"抵港"}\n\nbad\n{"status":"ok"}');
  expect(rows.map(row => row.line)).toEqual([1, 3, 4]);
  expect(rows.map(row => row.invalid)).toEqual([false, true, false]);
  expect(rows[2].label).toBe('ok');
  expect(logLines('{"pier":"DC21","status":"pending"}')[0].label).toBe('DC21 · pending');
});

test('calendar summaries distinguish local times from UTC', async () => {
  const rows = await calendarEvents('BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nSUMMARY:交接\r\nDTSTART:20261224T083000Z\r\nDTEND:20261224T090000Z\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n');
  expect(rows[0].start).toBe('2026-12-24 08:30:00 UTC');
  expect(rows[0].title).toBe('交接');
});

test('reading positions are bounded and isolated by key', () => {
  const cache = readingPositions<number>();
  for (let i = 0; i < 49; i++) cache.put(String(i), i);
  expect(cache.get('0')).toBeUndefined();
  expect(cache.get('48')).toBe(48);
  expect(cache.get('other')).toBeUndefined();
});
