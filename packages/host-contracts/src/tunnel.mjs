import { method, nullable, record, text } from './shared.mjs'

const TUNNEL_PROTOCOL = 'moss.tunnel/v1'
const tunnelApp = ['moss.frp']
const hostId = text(128)
const webState = { enum: ['stopped', 'starting', 'running', 'stopping', 'error'] }

export const tunnelContracts = {
  [TUNNEL_PROTOCOL]: {
    types: 'Tunnel',
    methods: {
      'web.start': method('tunnel:control', record({
        origin: text(2048),
      }), record({
        hostId,
        port: { type: 'integer', minimum: 1, maximum: 65535 },
        token: text(256),
        state: webState,
        startedAt: text(64),
      }), { surfaces: ['backend'], apps: tunnelApp }),
      'web.stop': method('tunnel:control', record({ hostId }, ['hostId']), record({ stopped: { type: 'boolean' } }), { surfaces: ['backend'], apps: tunnelApp }),
      'web.status': method('tunnel:control', record({}), record({
        hostId: nullable(hostId),
        state: webState,
        port: nullable({ type: 'integer', minimum: 1, maximum: 65535 }),
        startedAt: nullable(text(64)),
      }), { surfaces: ['backend'], apps: tunnelApp }),
    },
    events: {
      'web.changed': { permission: 'tunnel:control', input: record({
        hostId: nullable(hostId),
        state: webState,
        port: nullable({ type: 'integer', minimum: 1, maximum: 65535 }),
        startedAt: nullable(text(64)),
      }) },
    },
  },
}
