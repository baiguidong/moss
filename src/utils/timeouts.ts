// Constants for timeout values
const DEFAULT_TIMEOUT_MS = 120_000 // 2 minutes
const MAX_TIMEOUT_MS = 600_000 // 10 minutes

type EnvLike = Record<string, string | undefined>

export function getBashCommandTimeoutMs(
  requested: number | undefined,
  startInBackground: boolean,
  env: EnvLike = process.env,
): number {
  const timeout = requested || getDefaultBashTimeoutMs(env)
  // The advertised default maximum must not shorten an explicit long deadline.
  if (startInBackground) return timeout
  return Math.min(timeout, configuredBashMaximum(env) ?? timeout)
}

/**
 * Get the default timeout for bash operations in milliseconds
 * Checks BASH_DEFAULT_TIMEOUT_MS environment variable or returns 2 minutes default
 * @param env Environment variables to check (defaults to process.env for production use)
 */
export function getDefaultBashTimeoutMs(env: EnvLike = process.env): number {
  const envValue = env.BASH_DEFAULT_TIMEOUT_MS
  if (envValue) {
    const parsed = parseInt(envValue, 10)
    if (!isNaN(parsed) && parsed > 0) {
      return parsed
    }
  }
  return DEFAULT_TIMEOUT_MS
}

/**
 * Get the maximum timeout for bash operations in milliseconds
 * Checks BASH_MAX_TIMEOUT_MS environment variable or returns 10 minutes default
 * @param env Environment variables to check (defaults to process.env for production use)
 */
export function getMaxBashTimeoutMs(env: EnvLike = process.env): number {
  return configuredBashMaximum(env) ?? Math.max(MAX_TIMEOUT_MS, getDefaultBashTimeoutMs(env))
}

function configuredBashMaximum(env: EnvLike): number | undefined {
  const parsed = parseInt(env.BASH_MAX_TIMEOUT_MS ?? '', 10)
  return parsed > 0 ? Math.max(parsed, getDefaultBashTimeoutMs(env)) : undefined
}
