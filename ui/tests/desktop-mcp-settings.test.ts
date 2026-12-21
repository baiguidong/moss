import { describe, expect, it } from 'bun:test';

import {
  normalizeMcpStore,
  validateMcpServerConfig,
} from '../src/desktop-mcp-settings.mjs';

describe('desktop MCP settings', () => {
  it('normalizes stdio and streamable HTTP server configs', () => {
    expect(validateMcpServerConfig({
      command: ' node ',
      args: ['server.mjs'],
      env: { MODE: 'desktop' },
    })).toEqual({
      type: 'stdio',
      command: 'node',
      args: ['server.mjs'],
      env: { MODE: 'desktop' },
    });

    expect(validateMcpServerConfig({
      type: 'streamable-http',
      url: ' https://mcp.example.com/api ',
      oauth: {
        redirectUri: 'moss://moss/mcp/example/oauth/callback',
        authorizationServerOrigin: 'https://auth.example.com',
        resourceMetadataUrl: 'https://auth.example.com/.well-known/oauth-protected-resource/api',
      },
      disabledTools: ['dangerous_tool'],
    })).toEqual({
      type: 'http',
      url: 'https://mcp.example.com/api',
      oauth: {
        redirectUri: 'moss://moss/mcp/example/oauth/callback',
        authorizationServerOrigin: 'https://auth.example.com',
        resourceMetadataUrl: 'https://auth.example.com/.well-known/oauth-protected-resource/api',
      },
      disabledTools: ['dangerous_tool'],
    });
  });

  it('preserves explicit true and false across desktop settings reloads', () => {
    for (const config of [{ command: 'node' }, { type: 'http', url: 'https://example.test' }]) {
      expect(validateMcpServerConfig(config)).not.toHaveProperty('alwaysLoad');
      const store = normalizeMcpStore({ servers: { local: { enabled: true, config: { ...config, timeout: 1500 } } } });
      expect(normalizeMcpStore(store).servers.local.config.timeout).toBe(1500);
      expect(() => validateMcpServerConfig({ ...config, timeout: '1000' })).toThrow('number');
      for (const alwaysLoad of [true, false]) {
        const stored = normalizeMcpStore({ servers: { local: { enabled: true, config: { ...config, alwaysLoad } } } });
        expect(normalizeMcpStore(stored).servers.local.config.alwaysLoad).toBe(alwaysLoad);
      }
      expect(() => validateMcpServerConfig({ ...config, alwaysLoad: 'false' })).toThrow('boolean');
    }
  });

  it('drops malformed entries without discarding valid servers', () => {
    expect(normalizeMcpStore({
      servers: {
        valid_server: {
          enabled: true,
          config: { command: 'node' },
        },
        'invalid name': {
          enabled: true,
          config: { command: 'ignored' },
        },
        broken: {
          enabled: true,
          config: { type: 'http', url: 'file:///tmp/server' },
        },
      },
    }, 123)).toEqual({
      version: 1,
      servers: {
        valid_server: {
          enabled: true,
          config: { type: 'stdio', command: 'node', args: [] },
          updatedAt: 123,
        },
      },
    });
  });
});
