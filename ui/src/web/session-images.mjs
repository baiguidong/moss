import { createHash } from 'node:crypto';

const raster = /^image\/(?:png|jpeg|webp|gif|avif|bmp)$/i;
const dataUrl = /data:(image\/(?:png|jpeg|webp|gif|avif|bmp));base64,([A-Za-z0-9+/]+=*)/gi;

// Derive stable references from the authoritative history, including old turns
// with no backing workspace file. The model and persistence keep the originals.
export function projectSessionImages(value, sessionId, onImage) {
  const prefix = '/api/session-image?session=' + encodeURIComponent(sessionId) + '&image=';
  function reference(type, data) {
    const id = createHash('sha256').update(type).update('\0').update(data).digest('hex');
    onImage?.(id, type, data);
    return prefix + id;
  }
  function visit(item) {
    if (typeof item === 'string' && /data:image\//i.test(item)) {
      return item.replace(dataUrl, (_, type, data) => reference(type, data));
    }
    if (!item || typeof item !== 'object') return item;
    if (Array.isArray(item)) return item.map(visit);
    const type = item.media_type || item.mediaType || item.mimeType || item.type;
    const field = typeof item.base64 === 'string' ? 'base64' : 'data';
    if (typeof type === 'string' && raster.test(type) && typeof item[field] === 'string' && item[field]) {
      const result = { ...item, url: reference(type, item[field]) };
      delete result[field];
      if (item.type === 'base64') result.type = 'url';
      return result;
    }
    return Object.fromEntries(Object.entries(item).map(([key, child]) => [key, visit(child)]));
  }
  return visit(value);
}

export function projectSessionPayload(payload, fallbackId) {
  if (!payload || typeof payload !== 'object') return payload;
  // On a detail, sessionId belongs to the model runtime. Image reads use the
  // Moss record ID, also exposed as summary.id in history event envelopes.
  const sessionId = payload.id || payload.summary?.id || fallbackId || payload.sessionId;
  let out = payload;
  if (sessionId && Array.isArray(payload.history)) {
    out = { ...payload, history: projectSessionImages(payload.history, sessionId) };
  }
  if (payload.detail?.history) out = { ...out, detail: projectSessionPayload(payload.detail, sessionId) };
  return out;
}
