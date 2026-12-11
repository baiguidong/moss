// /api/auth describes entry into the workspace. Only a server-mode WebUI
// carries a Moss account in that session. FRP always uses the Host's account.
export function getServerAccountMode(web) {
  if (!web) return 'desktop';
  if (web.tunnelMode) return 'tunnel';
  return web.mode === 'server' ? 'web-session' : 'web-token';
}

export function isServerAccountSignedIn(mode, settings, hostAccount) {
  if (mode === 'web-session') return true;
  if (mode === 'tunnel') return Boolean(settings?.serverSignedIn && hostAccount);
  return settings?.serverSignedIn ?? Boolean(settings?.enterpriseAccountAccessToken);
}
