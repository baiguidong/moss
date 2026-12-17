import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { createHash, randomUUID, X509Certificate } from 'node:crypto';
import { join } from 'node:path';

// HTTPS and secure WebSockets share one TLS identity at the same host and port.
export function siteCertificate(url, certificate) {
  const endpoint = new URL(url);
  if (endpoint.protocol === 'wss:') endpoint.protocol = 'https:';
  if (endpoint.protocol !== 'https:') return null;
  return { origin: endpoint.origin, fingerprint: new X509Certificate(certificate.data).fingerprint256 };
}

export function certificateStore(provider) {
  const owner = createHash('sha256').update(provider.owner.key).digest('hex');
  const file = join(provider.dataDir, 'browser-certificates-' + owner + '.json');
  let entries;
  try { entries = new Map(JSON.parse(readFileSync(file, 'utf8'))); }
  catch { entries = new Map(); }
  const listeners = new Set();
  function save(next) {
    const temp = file + '.' + randomUUID();
    writeFileSync(temp, JSON.stringify([...next]), { mode: 0o600, flag: 'wx' });
    renameSync(temp, file);
    entries = next;
  }
  return {
    list: () => [...entries].map(([origin, fingerprint]) => ({ origin, fingerprint })),
    has: ({ origin, fingerprint }) => !!fingerprint && entries.get(origin) === fingerprint,
    approve({ origin, fingerprint }) { save(new Map(entries).set(origin, fingerprint)); },
    onRevoke(callback) { listeners.add(callback); return () => listeners.delete(callback); },
    async revoke({ origin, fingerprint }) {
      if (!this.has({ origin, fingerprint })) return;
      const next = new Map(entries);
      next.delete(origin);
      save(next);
      await Promise.all([...listeners].map(callback => callback(origin)));
    },
  };
}
