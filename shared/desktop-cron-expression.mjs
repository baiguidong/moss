function parseMossCronField(part, min, max) {
  if (part === '*') return { any: true };
  const values = new Set();
  for (const chunk of part.split(',')) {
    const m = chunk.match(/^(\*|\d+)(?:-(\d+))?(?:\/(\d+))?$/);
    if (!m) return null;
    const step = m[3] ? parseInt(m[3], 10) : 1;
    let start;
    let end;
    if (m[1] === '*') {
      start = min;
      end = max;
    } else {
      start = parseInt(m[1], 10);
      end = m[2] ? parseInt(m[2], 10) : (m[3] ? max : start);
    }
    if (!Number.isFinite(start) || !Number.isFinite(end) || step <= 0 || start > end) return null;
    for (let v = start; v <= end; v += step) {
      if (v < min || v > max) return null;
      values.add(v);
    }
  }
  return { any: false, values };
}

export function parseMossCronExpression(expr) {
  const parts = String(expr || '').trim().split(/\s+/);
  if (parts.length !== 5) return null;
  const ranges = [[0, 59], [0, 23], [1, 31], [1, 12], [0, 7]];
  const fields = [];
  for (let i = 0; i < 5; i += 1) {
    const field = parseMossCronField(parts[i], ranges[i][0], ranges[i][1]);
    if (!field) return null;
    fields.push(field);
  }
  return fields;
}
