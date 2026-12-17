import path from 'node:path';
import { createRequestRegistry } from '../host/request-registry.mjs';
import { createWebInteractions } from './interactions.mjs';
import { createWebOAuth } from './oauth.mjs';
import { createWebResources } from './resources.mjs';
import { createWebTerminals } from './terminal.mjs';
import { createOperationStore } from './operation-store.mjs';
import { startWebServer } from './server.mjs';
import { createTunnelWebHost } from './tunnel-host.mjs';

export function createDesktopTunnel({ registry, home, rendererRoot, createApps, createBrowser, resolveLaunch,
  createAppServices, resolvePreviewResource, snapshot, assertWorkAllowed, publish }) {
  let operations;
  let current;
  const controller = createTunnelWebHost({
    publish,
    async startServer({ origin, token }) {
      assertWorkAllowed();
      const env = { MOSS_WEB_HOST: '127.0.0.1', MOSS_WEB_PORT: '0', MOSS_WEB_ORIGIN: origin,
        MOSS_WEB_TUNNEL_MODE: '1', MOSS_WEB_TOKEN: token };
      // A turn may outlive its socket or even several tunnel restarts.
      operations ??= createOperationStore(path.join(home, 'web', 'requests.sqlite'));
      const events = createRequestRegistry();
      const scoped = { ...registry, subscribe: events.subscribe, publish: events.publish };
      const unsubscribe = registry.subscribe((method, payload) => {
        if (!method.startsWith('browser:')) events.publish(method, payload);
      });
      const resources = createWebResources({ env, maxEntries: 2048 });
      const interactions = createWebInteractions({ registry: scoped });
      const oauth = createWebOAuth({ env, publish: scoped.publish });
      const terminals = createWebTerminals({ registry: scoped, resolveLaunch });
      let apps, browser, server, services;
      async function close() {
        current = null;
        const results = await Promise.allSettled([
          unsubscribe, () => server ? server.close() : resources.close(), () => interactions.close(),
          () => oauth.close(), () => terminals.close(), () => apps?.close(), () => browser?.close(),
          () => services?.close(),
        ].map(async release => release()));
        const failure = results.find(result => result.status === 'rejected');
        if (failure) throw failure.reason;
      }
      try {
        services = createAppServices?.({ resources, interactions, origin });
        apps = createApps(scoped, resources);
        browser = createBrowser(scoped.publish);
        const overrides = new Map([...terminals.handlers, ...apps.handlers, ...interactions.handlers]);
        overrides.set('web:oauth-list', () => oauth.list());
        overrides.set('web:oauth-cancel', (_, { id }) => oauth.cancel(id));
        overrides.set('computer-use:status', () => ({ supported: false, enabled: false, phase: 'unsupported', requests: [], apps: [], sessionApps: [] }));
        server = await startWebServer({ registry: scoped, env, home, rendererRoot, browser, overrides,
          sharedOperations: operations, oauth, resources, apps, snapshot, resolvePreviewResource,
          onDisconnect: connectionId => terminals.disconnect(connectionId) });
        current = { apps, oauth, services };
        return { address: server.address, close };
      } catch (error) {
        await close();
        throw error;
      }
    },
  });
  return { ...controller, get current() { return current; },
    async shutdown() {
      await controller.stop();
      await operations?.close();
    },
  };
}
