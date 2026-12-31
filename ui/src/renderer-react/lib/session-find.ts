import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import remarkRehype from 'remark-rehype';
import type { Root, Text, Element, Parents } from 'hast';
import { remarkFileReferences } from './remark-file-references';
import { fileLinkLabel } from './markdown-links';
import type { TranscriptRenderMessage } from './agent-transcript';

export type FindHit = { messageId: string; block: number; start: number; end: number };
const limit = 10_000;
const parser = unified().use(remarkParse).use(remarkGfm).use(remarkFileReferences).use(remarkRehype, { allowDangerousHtml: true });
const blockTags = new Set(['p', 'li', 'pre', 'th', 'td', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6']);
const fold = (s: string) => s.replaceAll('İ', 'i').toLowerCase().replace(/\s/g, ' ');

type Piece = { node: Text; parent: Parents; code?: Element };
function textBlocks(tree: Root) {
  const blocks: Piece[][] = [];
  let last: Element | undefined;
  function visit(parent: Parents, owner?: Element, code?: Element) {
    for (const child of parent.children) {
      if (child.type === 'element') {
        if (child.tagName === 'a' && !child.properties['dataFileReference'] && child.children.length === 1 && child.children[0].type === 'text') {
          const label = child.children[0];
          label.value = fileLinkLabel(String(child.properties.href || ''), label.value) || label.value;
        }
        visit(child, blockTags.has(child.tagName) ? child : owner, child.tagName === 'code' ? child : code);
      } else if (child.type === 'text' && owner) {
        if (owner !== last) { blocks.push([]); last = owner; }
        blocks.at(-1)!.push({ node: child, parent, code });
      }
    }
  }
  visit(tree);
  return blocks;
}

// Transcript objects are immutable. Discard their parsed text when the row is released.
const cache = new WeakMap<TranscriptRenderMessage, string[]>();
function indexed(message: TranscriptRenderMessage) {
  let blocks = cache.get(message);
  if (blocks) return blocks;
  if (message.type === 'user_text' && !message.visualizationAnnotation) blocks = [fold(message.content)];
  else if (message.type === 'assistant_text') {
    const tree = parser.runSync(parser.parse(message.content), message.content);
    blocks = textBlocks(tree).map(parts => fold(parts.map(p => p.node.value).join('')));
  } else return [];
  cache.set(message, blocks);
  return blocks;
}

export function findSessionText(messages: TranscriptRenderMessage[], query: string) {
  const hits: FindHit[] = [];
  if (!query.trim()) return hits;
  const needle = fold(query);
  for (const message of messages) {
    for (const [block, text] of indexed(message).entries()) {
      for (let start = text.indexOf(needle); start >= 0; start = text.indexOf(needle, start + needle.length)) {
        hits.push({ messageId: message.id, block, start, end: start + needle.length });
        if (hits.length === limit) return hits;
      }
    }
  }
  return hits;
}

// Run on the same rendered Markdown tree as the index. React owns the marks,
// including ones that span inline formatting or appear in newly mounted rows.
export function markSessionHit(hit: FindHit) {
  return (tree: Root) => {
    let offset = 0;
    for (const { node, parent, code } of textBlocks(tree)[hit.block] || []) {
      const value = node.value;
      const start = Math.max(0, hit.start - offset), end = Math.min(value.length, hit.end - offset);
      offset += value.length;
      if (start >= end) continue;
      if (code) code.properties['data-find-code'] = true;
      const marked: Element = { type: 'element', tagName: 'mark', properties: { 'data-session-find-hit': true },
        children: [{ type: 'text', value: value.slice(start, end) }] };
      const index = parent.children.indexOf(node);
      parent.children.splice(index, 1, { type: 'text', value: value.slice(0, start) }, marked, { type: 'text', value: value.slice(end) });
    }
  };
}
