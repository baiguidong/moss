export const DEFAULT_WORKSPACE_VERSION_LIMITS = Object.freeze({ maxFiles: 10_000, maxTotalMB: 512 });

export function normalizeWorkspaceVersionLimits(value, previous) {
  function limit(key, unit) {
    const valid = n => Number.isSafeInteger(n) && n > 0 && Number.isSafeInteger(n * unit);
    if (valid(value?.[key])) return value[key];
    return valid(previous?.[key]) ? previous[key] : DEFAULT_WORKSPACE_VERSION_LIMITS[key];
  }
  return { maxFiles: limit('maxFiles', 1), maxTotalMB: limit('maxTotalMB', 1024 * 1024) };
}
