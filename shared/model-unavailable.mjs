// Some gateways omit a model-specific error code. Check the provider's own
// message, before any CLI guidance is appended. A missing URL also yields 404.
export function describesUnavailableModel(reason, requestedModel) {
  if (typeof reason !== 'string') return false;
  const text = reason.trim().toLowerCase().replace(/['"`]/g, '');
  if (/^(?:model:\s*\S+\s*$|unknown model\b)/.test(text)) return true;
  const match = /\bmodel(?: id)?\s+(?:(?:is|was)\s+)?(?:not found|unavailable|does not exist)\b/.test(text);
  if (match) return true;
  const named = /\bmodel(?: id)?\s+(\S+)\s+(?:(?:is|was)\s+)?(?:not found|unavailable|does not exist)\b/.exec(text);
  if (!named) return false;
  if (requestedModel) return named[1] === requestedModel.toLowerCase();
  return !['endpoint', 'url', 'route', 'path', 'api', 'service'].includes(named[1]);
}
