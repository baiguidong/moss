import { unified } from 'unified';
import remarkParse from 'remark-parse';
import type { Nodes } from 'mdast';
import type { AssistantOutputFile } from './assistant-output-files';

const parser = unified().use(remarkParse);

export function unlinkedOutputs(content: string, files: AssistantOutputFile[]) {
  if (!files.length || !content.includes('](')) return files;
  const linked = new Set<string>();
  const collect = (node: Nodes) => {
    if (node.type === 'link' || node.type === 'image') {
      if (/^(?:\/|[A-Za-z]:[\\/])/.test(node.url)) linked.add(node.url);
    } else if ('children' in node) node.children.forEach(collect);
  };
  collect(parser.parse(content));
  return files.filter(file => !linked.has(file.path));
}
