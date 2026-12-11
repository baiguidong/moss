const success = /^\s*(?:[✓✔√○↓]|(?:--- )?(?:PASS|SKIP)\b|\((?:pass|skip|todo)\)|ok \d|# Subtest:|=== RUN )|(?:\.\.\. (?:ok|ignored)| PASSED| SKIPPED)(?:\s+\[\s*\d+%\])?$/;
const retry = /^\s*FAILED - RETRYING\b|\b(?:retrying|skipped|optional|ignored)\W*$/i;
const diagnostic = /^\s*(?:[×✗✕✖]|(?:--- )?FAIL(?:ED)?\b|\(fail\)|E {3}|error\[[A-Z]\d)|\berror [A-Z]{1,8}\d/;
const error = /^(?:ERROR\b|fatal:|panic:|\w*(?:Error|Exception):|npm (?:error|ERR!)|Command timed out |CONFLICT \()|\b[1-9]\d* failed\b|\berror:|\bHTTP [45]\d\d\b|(?:No such file or directory|Permission denied|command not found)$/;
const summary = /^(?:FAIL|FAILED \(.+\))$|\b[1-9]\d* failed\b/;
const encoder = new TextEncoder();

export function failedCommandPreview(lines: readonly { text: string }[]) {
  // Stop measuring as soon as the preview reaches the upstream 4,000 byte threshold.
  let bytes = -1;
  for (const { text } of lines) {
    bytes += 1 + encoder.encode(text.slice(0, 4000)).length;
    if (bytes >= 4000) break;
  }
  if (bytes < 4000) return;
  const rows = lines.map(({ text }, index) => ({ key: text.slice(0, 300).trim(), index }))
    .filter(({ key }) => key && !/^(?:Error: )?Exit code -?\d+$/.test(key));
  const isFailure = (key: string) => !success.test(key) && !retry.test(key)
    && (diagnostic.test(key) || error.test(key) || /^\[ERROR\] +\S/.test(key));
  let tail = rows.length - 1;
  while (tail >= 0 && rows[tail].index >= lines.length - 30 && !isFailure(rows[tail].key)) tail--;
  if (tail >= 0 && rows[tail].index < lines.length - 30) tail = -1;
  const before = tail < 0 ? rows : rows.slice(0, tail);
  const first = before.find(row => diagnostic.test(row.key) && isFailure(row.key) && !summary.test(row.key))
    ?? before.find(row => /^\[ERROR\] +\S/.test(row.key) && !retry.test(row.key))
    ?? (tail < 0 ? before.find(row => isFailure(row.key) && !summary.test(row.key)) : undefined);
  const picked = new Set<number>();
  if (first) {
    picked.add(first.index);
    const next = before[before.indexOf(first) + 1];
    if (next && !success.test(next.key) && !retry.test(next.key)
      && !/^\P{L}*(?:Stack Trace:|Console|\[[A-Z]+\])?\P{L}*$/u.test(next.key)) picked.add(next.index);
  }
  if (tail >= 0) {
    const prev = rows[tail - 1];
    if (prev && isFailure(prev.key)) picked.add(prev.index);
    picked.add(rows[tail].index);
  }
  if (picked.size) return [...picked];
}
