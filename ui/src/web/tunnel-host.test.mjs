import test from 'node:test';
import assert from 'node:assert/strict';
import { createTunnelWebHost } from './tunnel-host.mjs';

test('starts one embedded Web Host and releases it for the owning App', async () => {
  const events = [];
  const servers = [];
  const host = createTunnelWebHost({
    startServer: async ({ token }) => {
      const server = { address: { port: 43129 }, token, closed: false, close: async () => { server.closed = true; } };
      servers.push(server);
      return server;
    },
    publish: (state, owner) => events.push({ state, owner }),
  });
  const owner = { appId: 'moss.frp', instanceId: 'moss.frp--default' };
  const started = await host.start({ origin: 'https://example.test', owner });
  assert.equal(started.state, 'running');
  assert.equal(started.port, 43129);
  assert.match(started.token, /^[\w-]{43}$/);
  assert.deepEqual(host.status(), { hostId: started.hostId, state: 'running', port: 43129, startedAt: events[0].state.startedAt });
  await assert.rejects(() => host.start({ origin: 'https://example.test', owner: { appId: 'moss.frp', instanceId: 'other' } }), /其他内网穿透/);
  assert.deepEqual(await host.stop({ hostId: started.hostId, owner }), { stopped: true });
  assert.equal(servers[0].closed, true);
  assert.equal(host.status().state, 'stopped');
});

test('stops an embedded Web Host when its App owner disappears', async () => {
  let closed = false;
  const host = createTunnelWebHost({
    startServer: async () => ({ address: { port: 43130 }, close: async () => { closed = true; } }),
  });
  const owner = { appId: 'moss.frp', instanceId: 'instance' };
  await host.start({ origin: 'https://example.test', owner });
  await host.ownerGone(owner);
  assert.equal(closed, true);
  assert.equal(host.status().state, 'stopped');
});
