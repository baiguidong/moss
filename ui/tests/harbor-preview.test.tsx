import { expect, test } from 'bun:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { resolveDocumentHref } from '../src/renderer-react/lib/markdown-links';
import { distinctTabLabels } from '../src/renderer-react/components/presentation/content-tabs';
import { logLines, calendarEvents } from '../src/renderer-react/components/preview/viewers/RecordViewer';
import { readingPositions } from '../src/renderer-react/components/preview/viewers/reading-position';
import { normalizeCodeLanguage } from '../src/renderer-react/components/structured/structured-renderer-registry';
import { MarkdownViewer } from '../src/renderer-react/components/preview/viewers/MarkdownViewer';
import { readTar, withOdsStyles } from '../src/renderer-react/components/preview/viewers/file-format-adapters';
import { packTar } from 'modern-tar';
import JSZip from 'jszip';
import { stripRtf } from 'rtf-to-text';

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

test('archive entries preserve UTF-8 paths and omit PAX headers', async () => {
  const name = '交接清单'.repeat(12) + '/东区/到港 100% #1.png';
  const bytes = await packTar([
    { header: { name, size: 3 }, body: 'abc' },
    { header: { name: '西区/到港 100% #1.png', size: 0 }, body: '' },
  ]);
  const entries = await readTar(new Uint8Array(bytes).buffer);
  expect(entries.map(e => e.name)).toEqual([name, '西区/到港 100% #1.png']);
  expect(new TextDecoder().decode(await entries[0].read())).toBe('abc');
  expect((await entries[1].read()).byteLength).toBe(0);
});

test('ODS compatibility adds only a missing stylesheet to the preview copy', async () => {
  const source = await new JSZip().file('content.xml', '中班 -2').generateAsync({ type: 'arraybuffer' });
  const adapted = await withOdsStyles(source);
  expect((await JSZip.loadAsync(source)).file('styles.xml')).toBeNull();
  const result = await JSZip.loadAsync(adapted);
  expect(await result.file('content.xml')!.async('string')).toBe('中班 -2');
  expect(await result.file('styles.xml')!.async('string')).toContain('office:document-styles');
  expect(await withOdsStyles(adapted)).toBe(adapted);
});

test('RTF keeps signed Unicode and strips font tables and fallback glyphs', () => {
  expect(stripRtf(String.raw`{\rtf1\ansi\uc1{\fonttbl{\f0 Arial;}}\u-31142?\u26500?\par B01}`)).toBe('虚构\nB01');
});

test('an inline delimited table has a single row of actions and excludes the header from its count', () => {
  const html = renderToStaticMarkup(<MarkdownViewer filePath="/demo/csv.md" content={'~~~csv\nid,port\n1,"A,B"\n~~~'} />);
  expect(html).toContain('data-block-toolbar="CSV"');
  expect(html).toContain('1 行');
  expect(html.match(/aria-label="复制"/g)).toHaveLength(1);
  expect(html).toContain('A,B');
});
