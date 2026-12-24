// In-memory only. Do not retain documents or iframe instances across tab switches.
export function readingPositions<T>() {
  const entries = new Map<string, T>();
  return {
    get: (key: string) => entries.get(key),
    put(key: string, value: T) {
      entries.delete(key);
      entries.set(key, value);
      if (entries.size > 48) entries.delete(entries.keys().next().value!);
    },
  };
}
