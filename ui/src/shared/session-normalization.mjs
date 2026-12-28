export function normalizeSessionKind(value) {
  if (value === 'cron') return 'cron';
  if (value === 'agent-mail') return 'agent-mail';
  return 'chat';
}

export function normalizeSessionEffort(value) {
  return ['low', 'medium', 'high', 'xhigh', 'max'].includes(value) ? value : null;
}

export function normalizeOriginChannel(value, sessionKind) {
  if (value === 'agent-mail' || sessionKind === 'agent-mail') return 'agent-mail';
  if (value === 'cron' || sessionKind === 'cron') return 'cron';
  if (typeof value === 'string' && /^(?:app:)?[a-z0-9][a-z0-9._-]{0,79}$/.test(value)) return value;
  return 'desktop';
}

export function normalizeToolDisplayMode(value, legacyAutoCollapse = null) {
  if (value === 'expanded' || value === 'collapsed' || value === 'merged') return value;
  if (typeof legacyAutoCollapse === 'boolean') {
    return legacyAutoCollapse ? 'collapsed' : 'expanded';
  }
  return null;
}

export function normalizeSessionPrompt(value) {
  return typeof value === 'string' && value.trim() ? value : '';
}

export function normalizeSessionSlashPrompt(value) {
  const prompt = typeof value === 'string' ? value.trim() : '';
  const match = /^\/(compact|review|code-review|init)(?:\s+([\s\S]+))?$/i.exec(prompt);
  if (!match) return null;
  const command = match[1].toLowerCase();
  const name = command === 'code-review' ? 'review' : command;
  return match[2] ? `/${name} ${match[2]}` : `/${name}`;
}
