// The Markdown parser consumes \. and \_ escapes. Recover the spelling only
// when the original drive path corresponds to the text node we're displaying.
function restoreWindowsPaths(source: string, text: string): string {
  let cursor = 0;
  let result = '';
  for (const match of source.matchAll(/\b[A-Za-z]:\\(?!\\)[^\s<>:"|?*\x60\[\]{}]+/g)) {
    const path = match[0];
    const decoded = path.replace(/\\([._])/g, '$1');
    const start = text.indexOf(decoded, cursor);
    if (start < 0) continue;
    result += text.slice(cursor, start) + path;
    cursor = start + decoded.length;
  }
  return cursor ? result + text.slice(cursor) : text;
}

// Only unambiguous paths in prose become candidates. The renderer checks existence.
// Never rewrite links, code, images, HTML or URL contents.
export function remarkFileReferences() {
  return (tree: any, file?: { value: unknown }) => {
    const source = typeof file?.value === 'string' ? file.value : '';
    const walk = (node: any) => {
      if (['link', 'linkReference', 'image', 'code', 'inlineCode', 'html'].includes(node.type) || !node.children) return;
      node.children = node.children.flatMap((child: any) => {
        if (child.type !== 'text') { walk(child); return [child]; }
        const from = child.position?.start?.offset;
        const to = child.position?.end?.offset;
        if (from != null && to != null && child.value.includes(':')) {
          child.value = restoreWindowsPaths(source.slice(from, to), child.value);
        }
        const value: string = child.value;
        const pattern = /(^|[\s：，；（(])((?:\/(?!\/)|[A-Za-z]:[\\/]|\.{1,2}[\\/]|[~～][\\/])[^\s<>"'`，。；！？、）)\[\]{}]+)/g;
        const parts: any[] = []; let end = 0;
        for (const match of value.matchAll(pattern)) {
          const start = match.index! + match[1].length;
          const reference = match[2].replace(/[.,;!?]+$/, '');
          if (!reference || reference === '/') continue;
          if (start > end) parts.push({ type: 'text', value: value.slice(end, start) });
          parts.push({ type: 'link', url: reference, data: { hProperties: { 'data-file-reference': true } }, children: [{ type: 'text', value: reference }] });
          end = start + reference.length;
        }
        if (!parts.length) return [child];
        if (end < value.length) parts.push({ type: 'text', value: value.slice(end) });
        return parts;
      });
    };
    walk(tree);
  };
}
