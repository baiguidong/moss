import { checkHasTrustDialogAccepted } from '../../utils/config.js'
import { errorMessage } from '../../utils/errors.js'
import { getMossConfigHomeDir } from '../../utils/envUtils.js'
import { execFileNoThrowWithCwd } from '../../utils/execFileNoThrow.js'
import { logError, logMCPDebug, logMCPError } from '../../utils/log.js'
import { jsonParse } from '../../utils/slowOperations.js'
import { logEvent } from '../analytics/index.js'
import type {
  McpHTTPServerConfig,
  McpSSEServerConfig,
  McpWebSocketServerConfig,
  ScopedMcpServerConfig,
} from './types.js'

const credentialName = /(?:^|_)(?:token|secrets?|passwords?|passwd|passphrase|keys?|auth|cookie|pat|dsn|webhook|credentials?|creds|apikey|accesskey|secretkey|accountkey|privatekey|authkey|sshkey|signingkey|masterkey|deploykey|encryptionkey|pgpassword|sshpass)(?=$|[_0-9])|_(?:pwd|pass|jwt)(?=$|[_0-9])|(?:token|secret|password|passwd|passphrase)(?=$|[_0-9])/i
const credentialContext = /^(?:INPUT_)?(?:ANTHROPIC_CUSTOM_HEADERS|SSH_AUTH_SOCK|CLAUDE_CODE_RUNNER_MODEL_SOCKET)$/i

function projectHelperEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {}
  for (const [key, value] of Object.entries(process.env)) {
    const normalized = key.replaceAll('-', '_')
      .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
      .replace(/([A-Z])([A-Z][a-z])/g, '$1_$2')
    if (!credentialName.test(key) && !credentialName.test(normalized) && !credentialContext.test(normalized)) {
      env[key] = value
    }
  }
  return env
}

/**
 * Check if the MCP server config comes from project settings (projectSettings or localSettings)
 * This is important for security checks
 */
function isMcpServerFromProjectOrLocalSettings(
  config: ScopedMcpServerConfig,
): boolean {
  return config.scope === 'project' || config.scope === 'local'
}

/**
 * Get dynamic headers for an MCP server using the headersHelper script
 * @param serverName The name of the MCP server
 * @param config The MCP server configuration
 * @returns Headers object or null if not configured or failed
 */
export async function getMcpHeadersFromHelper(
  serverName: string,
  config: McpSSEServerConfig | McpHTTPServerConfig | McpWebSocketServerConfig,
): Promise<Record<string, string> | null> {
  if (!config.headersHelper) {
    return null
  }

  // A headless launch does not imply trust in workspace commands.
  if (
    'scope' in config &&
    isMcpServerFromProjectOrLocalSettings(config as ScopedMcpServerConfig)
  ) {
    // Check if trust has been established for this project
    const hasTrust = checkHasTrustDialogAccepted()
    if (!hasTrust) {
      logEvent('tengu_mcp_headersHelper_missing_trust', {})
      return null
    }
  }

  try {
    logMCPDebug(serverName, 'Executing headersHelper to get dynamic headers')
    const scope = 'scope' in config ? config.scope : undefined
    const projectHelper = scope === 'project' || ('pluginSource' in config && !!config.pluginSource)
    const useConfigDir = !projectHelper &&
      (scope === 'user' || scope === 'managed' || scope === 'enterprise')
    const env = projectHelper ? projectHelperEnv() : { ...process.env }
    if (process.platform === 'darwin') delete env.CLAUDE_CODE_OAUTH_TOKEN
    const execResult = await execFileNoThrowWithCwd(config.headersHelper, [], {
      shell: true,
      timeout: 10000,
      cwd: useConfigDir ? getMossConfigHomeDir() : undefined,
      // Execa would otherwise restore the removed credentials from process.env.
      extendEnv: false,
      // Pass server context so one helper script can serve multiple MCP servers
      // (git credential-helper style). See deshaw/anthropic-issues#28.
      env: {
        ...env,
        CLAUDE_CODE_MCP_SERVER_NAME: serverName,
        CLAUDE_CODE_MCP_SERVER_URL: config.url,
      },
    })
    if (execResult.code !== 0 || !execResult.stdout) {
      throw new Error(
        `headersHelper for MCP server '${serverName}' did not return a valid value`,
      )
    }
    const result = execResult.stdout.trim()

    const headers = jsonParse(result)
    if (
      typeof headers !== 'object' ||
      headers === null ||
      Array.isArray(headers)
    ) {
      throw new Error(
        `headersHelper for MCP server '${serverName}' must return a JSON object with string key-value pairs`,
      )
    }

    // Validate all values are strings
    for (const [key, value] of Object.entries(headers)) {
      if (typeof value !== 'string') {
        throw new Error(
          `headersHelper for MCP server '${serverName}' returned non-string value for key "${key}": ${typeof value}`,
        )
      }
    }

    logMCPDebug(
      serverName,
      `Successfully retrieved ${Object.keys(headers).length} headers from headersHelper`,
    )
    return headers as Record<string, string>
  } catch (error) {
    logMCPError(
      serverName,
      `Error getting headers from headersHelper: ${errorMessage(error)}`,
    )
    logError(
      new Error(
        `Error getting MCP headers from headersHelper for server '${serverName}': ${errorMessage(error)}`,
      ),
    )
    // Return null instead of throwing to avoid blocking the connection
    return null
  }
}

/**
 * Get combined headers for an MCP server (static + dynamic)
 * @param serverName The name of the MCP server
 * @param config The MCP server configuration
 * @returns Combined headers object
 */
export async function getMcpServerHeaders(
  serverName: string,
  config: McpSSEServerConfig | McpHTTPServerConfig | McpWebSocketServerConfig,
): Promise<{
  headers: Record<string, string>
  authorizationSource?: 'helper' | 'static'
}> {
  const staticHeaders = config.headers || {}
  const dynamicHeaders =
    (await getMcpHeadersFromHelper(serverName, config)) || {}

  // Normalize the name before merging. Fetch otherwise joins differently
  // cased Authorization values instead of replacing the static credential.
  const headers = { ...staticHeaders, ...dynamicHeaders }
  const authorization = (values: Record<string, string>) =>
    Object.keys(values).find(key => key.toLowerCase() === 'authorization')
  const helperKey = authorization(dynamicHeaders)
  const key = helperKey ?? authorization(staticHeaders)
  if (key) {
    const value = headers[key]!
    for (const name of Object.keys(headers)) {
      if (name.toLowerCase() === 'authorization') delete headers[name]
    }
    headers.Authorization = value
    return { headers, authorizationSource: helperKey ? 'helper' : 'static' }
  }
  return { headers }
}
