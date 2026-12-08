// Preserve binary results used by document/preview APIs across JSON transport.
export function stringifyWire(value) {
  return JSON.stringify(value, (_key, item) => {
    if (item === undefined) return { $mossUndefined: true };
    if (item instanceof ArrayBuffer) return { $mossBinary: Array.from(new Uint8Array(item)) };
    if (ArrayBuffer.isView(item)) return { $mossBinary: Array.from(new Uint8Array(item.buffer, item.byteOffset, item.byteLength)) };
    return item;
  });
}

export function parseWire(value) {
  return JSON.parse(value, (_key, item) => {
    // A history frame can contain megabytes of base64. Enumerating a string
    // allocates one key per character. Only tagged objects need a key check.
    if (!item || typeof item !== 'object' || Array.isArray(item)) return item;
    if (item.$mossUndefined === true && Object.keys(item).length === 1) return undefined;
    if (Array.isArray(item.$mossBinary) && Object.keys(item).length === 1) {
      return Uint8Array.from(item.$mossBinary).buffer;
    }
    return item;
  });
}
