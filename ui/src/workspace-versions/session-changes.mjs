import path from 'node:path';
import { structuredPatch } from 'diff';

// Only share the immutable tree comparison. History ownership, partial
// coverage and path filtering remain specific to each request.
const inFlight = new WeakMap();
function compareTrees(versions, workspace, before, after, ownerRoot) {
  let requests = inFlight.get(versions);
  if (!requests) inFlight.set(versions, requests = new Map());
  const key = JSON.stringify([ownerRoot, workspace, before, after]);
  if (!requests.has(key)) {
    requests.set(key, Promise.resolve()
      .then(() => versions.observationStats(workspace, before, after, ownerRoot))
      .finally(() => requests.delete(key)));
  }
  return requests.get(key);
}

// Bind successful writes to the tool call and its owning turn. Never treat
// the proposed input, a shell log or a failed tool result as evidence.
export function sessionWritePaths(history, toolOwners) {
  const tools = new Map();
  const receipts = new Map();
  for (const event of history) {
    const blocks = event?.message?.content;
    if (event?.parent_tool_use_id || event?.isSidechain || !Array.isArray(blocks)) continue;
    if (event.type === 'assistant') {
      for (const block of blocks) {
        if (block?.type === 'tool_use' && ['Edit', 'Write', 'NotebookEdit'].includes(block.name)) tools.set(block.id, block);
      }
    } else if (event.type === 'user') {
      const results = blocks.filter(block => block?.type === 'tool_result');
      for (const result of results) {
        const call = tools.get(result.tool_use_id);
        const owners = toolOwners.get(result.tool_use_id);
        if (!call || owners?.size !== 1 || result.is_error) continue;
        const receipt = results.length === 1 ? event.toolUseResult ?? event.tool_use_result : undefined;
        const name = receipt?.filePath ?? call.input?.file_path ?? call.input?.notebook_path;
        if (typeof name !== 'string') continue;
        const [turn] = owners;
        if (!receipts.has(turn)) receipts.set(turn, new Set());
        receipts.get(turn).add(path.normalize(name));
      }
    }
  }
  return receipts;
}

// Rewinding removes turns from the live history. Retained observations belonging
// to other branches must never contribute a baseline or a file to this view.
export async function summarizeSessionChanges({ index, matched, receipts, versions, ownerRoot, filePath }) {
  const paths = new Map();
  const comparisons = new Map();
  let partial = false;
  for (const { userMessageId, hasTools } of index.turns.values()) {
    const records = matched.get(userMessageId);
    const record = records?.length === 1 ? records[0] : null;
    if (!record?.end || record.phase !== 'finalized' || record.coverage === 'unavailable') {
      partial ||= hasTools || Boolean(records?.length);
      continue;
    }
    partial ||= record.coverage === 'partial' || [record.baseline, record.end].some(snapshot =>
      snapshot.excluded.some(entry => !['版本内部数据', '依赖或构建缓存'].includes(entry.reason)));
    const turnFiles = receipts.get(userMessageId);
    for (const file of record.changes) {
      const touched = turnFiles?.has(file.filePath) || turnFiles?.has(path.join(record.sessionWorkspace || record.workspace, file.path));
      const previous = paths.get(file.filePath);
      const mixed = Boolean(previous?.mixed || record.overlaps?.length ||
        (previous && previous.last.afterOid !== file.beforeOid) || !touched);
      paths.set(file.filePath, {
        first: previous?.first || file, last: file, workspace: record.workspace, mixed,
        before: previous?.before || record.baseline.tree, after: record.end.tree,
      });
    }
  }
  const files = [];
  let diff;
  for (const [name, change] of paths) {
    const { first, last, before, after, workspace, mixed } = change;
    if (filePath && filePath !== name) continue;
    if (before === after || (!first.beforeOid && !last.afterOid)) continue;
    let stats = last;
    if (first !== last) {
      const key = JSON.stringify([workspace, before, after]);
      if (!comparisons.has(key)) {
        try {
          const rows = await compareTrees(versions, workspace, before, after, ownerRoot);
          comparisons.set(key, new Map(rows.map(row => [row.path, row])));
        } catch {
          partial = true;
          comparisons.set(key, null);
        }
      }
      const rows = comparisons.get(key);
      if (!rows?.has(last.path)) continue;
      stats = rows.get(last.path);
    }
    const status = !first.beforeOid ? 'added' : !last.afterOid ? 'deleted' : 'modified';
    const row = { filePath: name, path: last.path, status, mixed, additions: stats.additions, deletions: stats.deletions };
    files.push(row);
    if (name !== filePath) continue;
    if (stats.binary || Math.max(first.beforeSize || 0, last.afterSize || 0) > 1024 * 1024) {
      diff = { detail: '二进制或大型文件，只显示变更信息' };
      continue;
    }
    const read = async oid => oid ? (await versions.readObservationBlob(workspace, oid, ownerRoot)).toString('utf8') : '';
    try {
      const [oldText, newText] = await Promise.all([read(first.beforeOid), read(last.afterOid)]);
      const patch = structuredPatch(last.path, last.path, oldText, newText, undefined, undefined, { context: 3, timeout: 500 });
      diff = patch?.hunks.length ? { structuredPatch: patch.hunks } : { detail: patch ? '文件状态或权限发生变化' : '差异过大，仅显示变更统计' };
    } catch {
      diff = { detail: '无法读取这份快照的内容' };
      partial = true;
    }
  }
  files.sort((a, b) => a.path.localeCompare(b.path));
  return { files, partial, diff };
}
