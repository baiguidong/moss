import fsp from 'node:fs/promises';
import path from 'node:path';
import { fromMarkdown } from 'mdast-util-from-markdown';
import { parseFileReference } from './shared/file-reference.mjs';
import { isPathInsideDirectory } from './shared/file-path-utils.mjs';
import { extractDisplayTextFromTranscriptEntry, extractGeneratedFileAttachments, extractTextFromAssistantMessage, isDisplayTranscriptEntry } from './shared/session-history-display.mjs';

function shareAttachmentMime(filePath) {
  const extension = path.extname(filePath).toLowerCase();
  return {
    '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
    '.webp': 'image/webp', '.avif': 'image/avif', '.bmp': 'image/bmp', '.svg': 'image/svg+xml',
    '.txt': 'text/plain', '.md': 'text/markdown', '.csv': 'text/csv', '.json': 'application/json',
    '.pdf': 'application/pdf',
  }[extension] || 'application/octet-stream';
}

function isShareImageMime(mimeType) {
  return /^image\/(?:png|jpeg|webp|gif|avif|bmp|svg\+xml)$/i.test(mimeType);
}

function localMarkdownLinks(content) {
  const links = [];
  function visit(node) {
    if (node.type === 'link' || node.type === 'image') {
      const ref = parseFileReference(node.url);
      if (ref && !node.url.startsWith('//') && !/^file:\/\/[^/]/i.test(node.url) && path.extname(ref.path)) {
        const label = node.alt || node.children?.map(child => child.value || '').join('') || path.basename(ref.path);
        links.push({ path: ref.path, label, start: node.position.start.offset, end: node.position.end.offset });
      }
      return;
    }
    node.children?.forEach(visit);
  }
  if (content.includes('](')) visit(fromMarkdown(content));
  return links;
}

const maxFileSize = 6 * 1024 * 1024;

async function readShareAttachment(filePath, readablePath) {
  const name = path.basename(filePath);
  const mimeType = shareAttachmentMime(filePath);
  const attachment = { kind: isShareImageMime(mimeType) ? 'image' : 'file', name, mimeType, size: null };
  if (!readablePath) return attachment;
  try {
    const stat = await fsp.stat(readablePath);
    if (!stat.isFile()) return null;
    attachment.size = stat.size;
    if (stat.size <= maxFileSize) {
      const data = await fsp.readFile(readablePath);
      if (data.length <= maxFileSize) attachment.dataUrl = `data:${mimeType};base64,${data.toString('base64')}`;
    }
  } catch {
    // Keep the original attachment visible when its local file is gone.
  }
  return attachment;
}

export async function buildSessionShareMessages(history, { workspace, ownedWorkspace, presentedFiles = [] }) {
  const realRoot = workspace && await fsp.realpath(workspace).catch(() => null);
  const owned = realRoot && ownedWorkspace && realRoot === await fsp.realpath(ownedWorkspace).catch(() => null);
  const presented = new Set(presentedFiles.filter(file => typeof file === 'string').map(file => path.resolve(file)));
  const messages = [];
  for (const entry of Array.isArray(history) ? history : []) {
    if (!isDisplayTranscriptEntry(entry) || !['user', 'assistant'].includes(entry.type)) continue;
    const user = entry.type === 'user';
    let content = user ? (typeof entry.prompt === 'string' ? entry.prompt : extractDisplayTextFromTranscriptEntry(entry)).trim() : extractTextFromAssistantMessage(entry).trim();
    const footer = user && extractGeneratedFileAttachments(content);
    if (footer) content = footer.content;
    const attachments = [];
    const indices = new Map();
    async function add(file, explicit = false) {
      if (typeof file !== 'string' || !file.trim()) return;
      const localPath = workspace && !/^[a-z][a-z\d+.-]*:\/\//i.test(file) ? path.resolve(workspace, file) : null;
      const key = localPath || file;
      if (indices.has(key)) return indices.get(key);
      if (attachments.length >= 20) return;
      let readable = null;
      if (localPath && explicit) readable = localPath;
      else if (localPath && realRoot && isPathInsideDirectory(workspace, localPath) && (owned || presented.has(localPath))) {
        const real = await fsp.realpath(localPath).catch(() => null);
        if (real && isPathInsideDirectory(realRoot, real)) readable = real;
      }
      const attachment = await readShareAttachment(localPath || file, readable);
      if (!attachment) return;
      const index = attachments.length;
      indices.set(key, index);
      attachments.push(attachment);
      return index;
    }
    for (const list of [entry.files, entry.images]) {
      if (Array.isArray(list)) for (const file of list) await add(file, user && typeof entry.prompt === 'string');
    }
    for (const block of Array.isArray(entry.message?.content) ? entry.message.content : []) {
      if (block?.type !== 'tool_result') continue;
      let result = block.content;
      if (typeof result === 'string') {
        try { result = JSON.parse(result); } catch { continue; }
      }
      await add(result?.filePath);
      if (Array.isArray(result?.filePaths)) for (const file of result.filePaths) await add(file);
    }
    if (footer) for (const file of footer.files) await add(file);
    if (!user) {
      const replacements = [];
      for (const link of localMarkdownLinks(content)) {
        const index = await add(link.path);
        const label = link.label === link.path ? path.basename(link.path) : link.label;
        const text = attachments[index]?.dataUrl ? `[${label}](moss-attachment:${index})` : label;
        replacements.push({ ...link, text });
      }
      for (const { start, end, text } of replacements.reverse()) content = content.slice(0, start) + text + content.slice(end);
    }
    if (content || attachments.length) messages.push({ role: entry.type, content, attachments });
  }
  return messages.slice(-200);
}
