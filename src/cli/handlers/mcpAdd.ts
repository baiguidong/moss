import { ensureTransport, parseHeaders } from '../../services/mcp/utils.js'
import { parseEnvVars } from '../../utils/envUtils.js'

export type McpAddOptions = {
  scope?: string
  transport?: string
  env?: string[]
  header?: string[]
  clientSecret?: true
  clientId?: string
  callbackPort?: string
}

export function mcpConfigFromArgs(
  commandOrUrl: string,
  args: string[],
  options: McpAddOptions,
) {
  const type = ensureTransport(options.transport === 'streamable-http' ? 'http' : options.transport)
  if (type === 'stdio') {
    return { type, command: commandOrUrl, args, env: parseEnvVars(options.env) }
  }
  const callbackPort = options.callbackPort === undefined
    ? undefined
    : Number.parseInt(options.callbackPort, 10)
  if (callbackPort !== undefined && !(callbackPort >= 1 && callbackPort <= 65535)) {
    throw new Error('--callback-port must be a whole number from 1 to 65535')
  }
  const clientId = options.clientId
  return {
    type,
    url: commandOrUrl,
    ...(options.header && { headers: parseHeaders(options.header) }),
    ...((clientId || callbackPort) && { oauth: {
      ...(clientId && { clientId }),
      ...(callbackPort && { callbackPort }),
    } }),
  }
}
