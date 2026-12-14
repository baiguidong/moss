/**
 * Read tool output limits.  Two caps apply to text reads:
 *
 *   | limit         | default | checks                    | cost          | on overflow     |
 *   |---------------|---------|---------------------------|---------------|-----------------|
 *   | maxSizeBytes  | 256 KB  | TOTAL FILE SIZE (not out) | 1 stat        | throws pre-read |
 *   | maxTokens     | 25000   | actual output tokens      | API roundtrip | pages whole text|
 *
 * Known mismatch: maxSizeBytes gates on total file size, not the slice.
 * Tested truncating instead of throwing for explicit-limit reads that
 * exceed the byte cap (#21841, Mar 2026).  Reverted: tool error rate
 * dropped but mean tokens rose — the throw path yields a ~100-byte error
 * tool-result while truncation yields ~25K tokens of content at the cap.
 */
import { getAdvancedSetting } from 'src/services/advancedSettings.js'
export class MaxFileReadTokenExceededError extends Error {
  constructor(
    public tokenCount: number,
    public maxTokens: number,
    hint = '',
  ) {
    super(
      `File content (${tokenCount} tokens) exceeds maximum allowed tokens (${maxTokens}). Use offset and limit parameters to read specific portions of the file, or search for specific content instead of reading the whole file.${hint}`,
    )
    this.name = 'MaxFileReadTokenExceededError'
  }
}

export const DEFAULT_MAX_OUTPUT_TOKENS = 25000
// Compressed input bytes, independent of the text and model-output limits.
export const MAX_IMAGE_READ_BYTES = 20 * 1024 * 1024

/**
 * Env var override for max output tokens. Returns undefined when unset/invalid
 * so the caller can fall through to the next precedence tier.
 */
function getEnvMaxTokens(): number | undefined {
  const override = process.env.CLAUDE_CODE_FILE_READ_MAX_OUTPUT_TOKENS
  if (override) {
    const parsed = parseInt(override, 10)
    if (!isNaN(parsed) && parsed > 0) {
      return parsed
    }
  }
  return undefined
}

export type FileReadingLimits = {
  maxTokens: number
  maxSizeBytes: number
  includeMaxSizeInPrompt?: boolean
  targetedRangeNudge?: boolean
}

/**
 * Default limits for Read tool when the ToolUseContext doesn't supply an
 * override. Desktop settings are session-scoped snapshots, so this must be
 * resolved inside the active session context instead of cached globally.
 *
 * Precedence for maxTokens: env var > session advanced setting.
 */
export function getDefaultFileReadingLimits(): FileReadingLimits {
  const envMaxTokens = getEnvMaxTokens()

  return {
    maxSizeBytes: getAdvancedSetting('moss_file_read_max_size_bytes'),
    maxTokens:
      envMaxTokens ?? getAdvancedSetting('moss_file_read_max_tokens'),
  }
}
