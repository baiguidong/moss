/**
 * MCP subcommand handlers — extracted from main.tsx for lazy loading.
 * These are dynamically imported only when the corresponding `moss mcp *` command runs.
 */

import { stat } from 'fs/promises';
import pMap from 'p-map';
import { cwd } from 'process';
import { type AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS, logEvent } from '../../services/analytics/index.js';
import { clearMcpClientConfig, clearServerTokensFromLocalStorage, getMcpClientConfig, readClientSecret, saveMcpClientSecret } from '../../services/mcp/auth.js';
import { clearMcpAuthCache, connectToServer, getMcpServerConnectionBatchSize } from '../../services/mcp/client.js';
import { addMcpConfig, expandEnvVars, getAllMcpConfigs, getMcpConfigByName, getMcpConfigsByScope, removeMcpConfig } from '../../services/mcp/config.js';
import type { ConfigScope, ScopedMcpServerConfig } from '../../services/mcp/types.js';
import { describeMcpConfigFilePath, ensureConfigScope, getScopeLabel } from '../../services/mcp/utils.js';
import { mcpConfigFromArgs, type McpAddOptions } from './mcpAdd.js';
import { getCurrentProjectConfig, getGlobalConfig, saveCurrentProjectConfig } from '../../utils/config.js';
import { isFsInaccessible } from '../../utils/errors.js';
import { gracefulShutdown } from '../../utils/gracefulShutdown.js';
import { safeParseJSON } from '../../utils/json.js';
import { cliError, cliOk } from '../exit.js';
import { displayValue, healthIssue, inspectionBlock, singleLine } from './mcpInspection.js';
import { readMcpConfig } from './mcpStdin.js';
async function checkMcpServerHealth(name: string, server: ScopedMcpServerConfig): Promise<string> {
  try {
    const blocked = inspectionBlock(name, server);
    if (blocked) return blocked;
    const result = await connectToServer(name, server);
    if (result.type === 'connected') {
      if (result.capabilities.tools) {
        try {
          await result.client.listTools(undefined, { timeout: 5000 });
        } catch (error) {
          if (error instanceof Error && ('code' in error && error.code === 401 || error.name === 'UnauthorizedError')) {
            return '! Needs authentication';
          }
          const detail = error instanceof Error ? healthIssue(error.message, server) : '';
          return '! Connected · tools fetch failed' + (detail ? ' - ' + detail : '');
        }
      }
      return '✓ Connected';
    } else if (result.type === 'needs-auth') {
      return '! Needs authentication';
    } else {
      const detail = result.type === 'failed' && result.error && healthIssue(result.error, server);
      return '✗ Failed to connect' + (detail ? ' - ' + detail : '');
    }
  } catch (_error) {
    return '✗ Connection error';
  }
}

// mcp serve (lines 4512–4532)
export async function mcpServeHandler({
  debug,
  verbose
}: {
  debug?: boolean;
  verbose?: boolean;
}): Promise<void> {
  const providedCwd = cwd();
  logEvent('tengu_mcp_start', {});
  try {
    await stat(providedCwd);
  } catch (error) {
    if (isFsInaccessible(error)) {
      cliError(`Error: Directory ${providedCwd} does not exist`);
    }
    throw error;
  }
  try {
    const {
      setup
    } = await import('../../setup.js');
    await setup(providedCwd, 'default', false, false, undefined, false);
    const {
      startMCPServer
    } = await import('../../entrypoints/mcp.js');
    await startMCPServer(providedCwd, debug ?? false, verbose ?? false);
  } catch (error) {
    cliError(`Error: Failed to start MCP server: ${error}`);
  }
}

// mcp remove (lines 4545–4635)
export async function mcpRemoveHandler(name: string, options: {
  scope?: string;
}): Promise<void> {
  // Look up config before removing so we can clean up secure storage
  const serverBeforeRemoval = getMcpConfigByName(name);
  const cleanupSecureStorage = () => {
    if (serverBeforeRemoval && (serverBeforeRemoval.type === 'sse' || serverBeforeRemoval.type === 'http')) {
      clearServerTokensFromLocalStorage(name, serverBeforeRemoval);
      clearMcpClientConfig(name, serverBeforeRemoval);
    }
  };
  try {
    if (options.scope) {
      const scope = ensureConfigScope(options.scope);
      logEvent('tengu_mcp_delete', {
        name: name as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS,
        scope: scope as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS
      });
      await removeMcpConfig(name, scope);
      await clearMcpAuthCache(name);
      cleanupSecureStorage();
      process.stdout.write(`Removed MCP server ${name} from ${scope} config\n`);
      cliOk(`File modified: ${describeMcpConfigFilePath(scope)}`);
    }

    // If no scope specified, check where the server exists
    const projectConfig = getCurrentProjectConfig();
    const globalConfig = getGlobalConfig();

    // Check if server exists in project scope (.mcp.json)
    const {
      servers: projectServers
    } = getMcpConfigsByScope('project');
    const mcpJsonExists = !!projectServers[name];

    // Count how many scopes contain this server
    const scopes: Array<Exclude<ConfigScope, 'dynamic'>> = [];
    if (projectConfig.mcpServers?.[name]) scopes.push('local');
    if (mcpJsonExists) scopes.push('project');
    if (globalConfig.mcpServers?.[name]) scopes.push('user');
    if (scopes.length === 0) {
      cliError(`No MCP server found with name: "${singleLine(name)}"`);
    } else if (scopes.length === 1) {
      // Server exists in only one scope, remove it
      const scope = scopes[0]!;
      logEvent('tengu_mcp_delete', {
        name: name as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS,
        scope: scope as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS
      });
      await removeMcpConfig(name, scope);
      await clearMcpAuthCache(name);
      cleanupSecureStorage();
      process.stdout.write(`Removed MCP server "${name}" from ${scope} config\n`);
      cliOk(`File modified: ${describeMcpConfigFilePath(scope)}`);
    } else {
      // Server exists in multiple scopes
      process.stderr.write(`MCP server "${name}" exists in multiple scopes:\n`);
      scopes.forEach(scope => {
        process.stderr.write(`  - ${getScopeLabel(scope)} (${describeMcpConfigFilePath(scope)})\n`);
      });
      process.stderr.write('\nTo remove from a specific scope, use:\n');
      scopes.forEach(scope => {
        process.stderr.write(`  moss mcp remove "${name}" -s ${scope}\n`);
      });
      cliError();
    }
  } catch (error) {
    cliError((error as Error).message);
  }
}

// mcp list (lines 4641–4688)
export async function mcpListHandler(): Promise<void> {
  logEvent('tengu_mcp_list', {});
  const {
    servers: configs, errors
  } = await getAllMcpConfigs();
  for (const error of errors) {
    console.error(singleLine(`${error.file ?? '.mcp.json'}: ${error.message}`));
  }
  if (Object.keys(configs).length === 0) {
    // biome-ignore lint/suspicious/noConsole:: intentional console output
    console.log('No MCP servers configured. Use `moss mcp add` to add a server.');
  } else {
    // biome-ignore lint/suspicious/noConsole:: intentional console output
    console.log('Checking MCP server health...\n');

    // Check servers concurrently
    const entries = Object.entries(configs);
    const results = await pMap(entries, async ([name, server]) => ({
      name,
      server,
      status: await checkMcpServerHealth(name, server)
    }), {
      concurrency: getMcpServerConnectionBatchSize()
    });
    const displayConfigs = new Map<ConfigScope, Record<string, ScopedMcpServerConfig>>();
    for (const {
      name,
      server: { scope },
      status
    } of results) {
      if (scope !== 'user' && scope !== 'local' && scope !== 'project' && scope !== 'enterprise') continue;
      if (!displayConfigs.has(scope)) displayConfigs.set(scope, getMcpConfigsByScope(scope, false).servers);
      const server = displayConfigs.get(scope)?.[name];
      if (!server) continue;
      // Intentionally excluding sse-ide servers here since they're internal
      if (server.type === 'sse') {
        // biome-ignore lint/suspicious/noConsole:: intentional console output
        console.log(singleLine(`${name}: ${server.url} (SSE) - ${status}`));
      } else if (server.type === 'http') {
        // biome-ignore lint/suspicious/noConsole:: intentional console output
        console.log(singleLine(`${name}: ${server.url} (HTTP) - ${status}`));
      } else if (server.type === 'ws') {
        console.log(singleLine(`${name}: ${server.url} (WS) - ${status}`));
      } else if (!server.type || server.type === 'stdio') {
        const args = Array.isArray(server.args) ? server.args : [];
        // biome-ignore lint/suspicious/noConsole:: intentional console output
        console.log(singleLine(`${name}: ${server.command} ${args.join(' ')} - ${status}`));
      }
    }
  }
  // Use gracefulShutdown to properly clean up MCP server connections
  // (process.exit bypasses cleanup handlers, leaving child processes orphaned)
  await gracefulShutdown(0);
}

// mcp get (lines 4694–4786)
export async function mcpGetHandler(name: string): Promise<void> {
  logEvent('tengu_mcp_get', {
    name: name as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS
  });
  const server = getMcpConfigByName(name, false);
  if (!server) {
    cliError(`No MCP server found with name: ${singleLine(name)}`);
  }

  // biome-ignore lint/suspicious/noConsole:: intentional console output
  console.log(singleLine(`${name}:`));
  // biome-ignore lint/suspicious/noConsole:: intentional console output
  console.log(singleLine(`  Scope: ${getScopeLabel(server.scope)}`));

  // Check server health
  const connection = { ...expandEnvVars(server).expanded, scope: server.scope };
  const status = await checkMcpServerHealth(name, connection);
  // biome-ignore lint/suspicious/noConsole:: intentional console output
  console.log(singleLine(`  Status: ${status}`));

  // Intentionally excluding sse-ide servers here since they're internal
  if (server.type === 'sse') {
    // biome-ignore lint/suspicious/noConsole:: intentional console output
    console.log(`  Type: sse`);
    // biome-ignore lint/suspicious/noConsole:: intentional console output
    console.log(singleLine(`  URL: ${server.url}`));
    if (server.headers) {
      // biome-ignore lint/suspicious/noConsole:: intentional console output
      console.log('  Headers:');
      for (const [key, value] of Object.entries(server.headers)) {
        // biome-ignore lint/suspicious/noConsole:: intentional console output
        console.log(singleLine(`    ${key}: ${displayValue(key, value)}`));
      }
    }
    if (server.oauth?.clientId || server.oauth?.callbackPort) {
      const parts: string[] = [];
      if (server.oauth.clientId) {
        parts.push('client_id configured');
        const clientConfig = connection.type === 'sse' && getMcpClientConfig(name, connection);
        if (clientConfig && clientConfig.clientSecret) parts.push('client_secret configured');
      }
      if (server.oauth.callbackPort) parts.push(`callback_port ${server.oauth.callbackPort}`);
      // biome-ignore lint/suspicious/noConsole:: intentional console output
      console.log(singleLine(`  OAuth: ${parts.join(', ')}`));
    }
  } else if (server.type === 'http') {
    // biome-ignore lint/suspicious/noConsole:: intentional console output
    console.log(`  Type: http`);
    // biome-ignore lint/suspicious/noConsole:: intentional console output
    console.log(singleLine(`  URL: ${server.url}`));
    if (server.headers) {
      // biome-ignore lint/suspicious/noConsole:: intentional console output
      console.log('  Headers:');
      for (const [key, value] of Object.entries(server.headers)) {
        // biome-ignore lint/suspicious/noConsole:: intentional console output
        console.log(singleLine(`    ${key}: ${displayValue(key, value)}`));
      }
    }
    if (server.oauth?.clientId || server.oauth?.callbackPort) {
      const parts: string[] = [];
      if (server.oauth.clientId) {
        parts.push('client_id configured');
        const clientConfig = connection.type === 'http' && getMcpClientConfig(name, connection);
        if (clientConfig && clientConfig.clientSecret) parts.push('client_secret configured');
      }
      if (server.oauth.callbackPort) parts.push(`callback_port ${server.oauth.callbackPort}`);
      // biome-ignore lint/suspicious/noConsole:: intentional console output
      console.log(singleLine(`  OAuth: ${parts.join(', ')}`));
    }
  } else if (!server.type || server.type === 'stdio') {
    // biome-ignore lint/suspicious/noConsole:: intentional console output
    console.log(`  Type: stdio`);
    // biome-ignore lint/suspicious/noConsole:: intentional console output
    console.log(singleLine(`  Command: ${server.command}`));
    const args = Array.isArray(server.args) ? server.args : [];
    // biome-ignore lint/suspicious/noConsole:: intentional console output
    console.log(singleLine(`  Args: ${args.join(' ')}`));
    if (server.env) {
      // biome-ignore lint/suspicious/noConsole:: intentional console output
      console.log('  Environment:');
      for (const [key, value] of Object.entries(server.env)) {
        // biome-ignore lint/suspicious/noConsole:: intentional console output
        console.log(singleLine(`    ${key}=${displayValue(key, value)}`));
      }
    }
  }
  // biome-ignore lint/suspicious/noConsole:: intentional console output
  if ('timeout' in server && server.timeout !== undefined) {
    const note = server.timeout < 1000 ? ' (ignored: below 1000ms minimum)' : '';
    console.log(`  Timeout: ${server.timeout}ms${note}`);
  }
  console.log(`\nTo remove this server, run: moss mcp remove "${singleLine(name)}" -s ${server.scope}`);
  // Use gracefulShutdown to properly clean up MCP server connections
  // (process.exit bypasses cleanup handlers, leaving child processes orphaned)
  await gracefulShutdown(0);
}

export async function mcpAddHandler(name: string, commandOrUrl: string, args: string[], options: McpAddOptions): Promise<void> {
  try {
    const scope = ensureConfigScope(options.scope);
    const config = mcpConfigFromArgs(commandOrUrl, args, options);
    if (config.type === 'stdio' && !options.transport && /^https?:\/\//i.test(commandOrUrl)) {
      console.error('Warning: treating the URL as a stdio command. Use --transport http or --transport sse for remote servers.');
    }
    if (config.type === 'stdio' && (options.clientId || options.callbackPort || options.clientSecret)) {
      console.error('Warning: OAuth options only apply to HTTP and SSE servers.');
    }
    await saveMcpServer(name, config, scope, options.clientSecret, 'cli');
  } catch (error) {
    cliError((error as Error).message);
  }
}

export async function mcpAddJsonHandler(name: string, json: string, options: {
  scope?: string;
  clientSecret?: true;
}): Promise<void> {
  try {
    const scope = ensureConfigScope(options.scope);
    const parsedJson = safeParseJSON(json === '-' ? await readMcpConfig() : json);
    await saveMcpServer(name, parsedJson, scope, options.clientSecret, 'json');
  } catch (error) {
    cliError((error as Error).message);
  }
}

async function saveMcpServer(
  name: string,
  parsedJson: unknown,
  scope: ReturnType<typeof ensureConfigScope>,
  promptForSecret: boolean | undefined,
  source: 'cli' | 'json',
): Promise<void> {
  // Read secret before writing config so cancellation doesn't leave partial state
  const needsSecret = promptForSecret && parsedJson && typeof parsedJson === 'object' && 'type' in parsedJson && (parsedJson.type === 'sse' || parsedJson.type === 'http') && 'url' in parsedJson && typeof parsedJson.url === 'string' && 'oauth' in parsedJson && parsedJson.oauth && typeof parsedJson.oauth === 'object' && 'clientId' in parsedJson.oauth;
  const clientSecret = needsSecret ? await readClientSecret() : undefined;
  await addMcpConfig(name, parsedJson, scope);
  const transportType = parsedJson && typeof parsedJson === 'object' && 'type' in parsedJson ? String(parsedJson.type || 'stdio') : 'stdio';
  if (clientSecret && parsedJson && typeof parsedJson === 'object' && 'type' in parsedJson && (parsedJson.type === 'sse' || parsedJson.type === 'http') && 'url' in parsedJson && typeof parsedJson.url === 'string') {
    saveMcpClientSecret(name, {
      type: parsedJson.type,
      url: parsedJson.url
    }, clientSecret);
  }
  logEvent('tengu_mcp_add', {
    scope: scope as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS,
    source: source as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS,
    type: transportType as AnalyticsMetadata_I_VERIFIED_THIS_IS_NOT_CODE_OR_FILEPATHS
  });
  const location = source === 'cli' ? `\nFile modified: ${singleLine(describeMcpConfigFilePath(scope))}` : '';
  cliOk(`Added ${transportType} MCP server ${name} to ${scope} config${location}`);
}

// mcp reset-project-choices (lines 4935–4952)
export async function mcpResetChoicesHandler(): Promise<void> {
  logEvent('tengu_mcp_reset_mcpjson_choices', {});
  saveCurrentProjectConfig(current => ({
    ...current,
    enabledMcpjsonServers: [],
    disabledMcpjsonServers: [],
    enableAllProjectMcpServers: false
  }));
  cliOk('All project-scoped (.mcp.json) server approvals and rejections have been reset.\n' + 'You will be prompted for approval next time you start Moss.');
}
