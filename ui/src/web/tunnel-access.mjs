// Desktop settings events can originate outside any Web request context.
export function tunnelSettings(value) {
  const settings = { ...value, enterpriseAccount: { ...value.enterpriseAccount } };
  for (const key of ['accessToken', 'refreshToken', 'userPassword']) {
    delete settings.enterpriseAccount[key];
    delete settings['enterpriseAccount' + key[0].toUpperCase() + key.slice(1)];
  }
  delete settings.apiKey;
  if (settings.runtimeModel) {
    settings.runtimeModel = { ...settings.runtimeModel };
    delete settings.runtimeModel.apiKey;
  }
  return settings;
}

const localOnly = new Set([
  'agent:get-auth-debug', 'app:install-archive', 'app-market:install', 'app:restore-builtin',
  'app:rollback', 'app:set-grants', 'resource-monitor:release-backend',
]);

export function assertTunnelAccess(method, args) {
  if (localOnly.has(method)) throw new Error('请在本机 Moss 客户端处理此操作。');
  if (method.startsWith('app:') || method.startsWith('app-market:')) {
    const targetsTunnel = value => typeof value === 'string'
      ? value === 'moss.frp' || value.startsWith('moss.frp--') || value.startsWith('moss.frp/')
      : value && typeof value === 'object' && Object.values(value).some(targetsTunnel);
    if (targetsTunnel(args)) throw new Error('请在本机管理内网穿透。');
  }
}

export function tunnelEventVisible(method, payload) {
  return !method.startsWith('computer-use:')
    && !method.startsWith('update:') && !method.startsWith('screen-capture:')
    && !(method === 'app:runtime-event' && payload?.appId === 'moss.frp');
}
