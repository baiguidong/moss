import { getParserModule } from '../../utils/bash/bashParser.js'
import { parseForSecurityFromAst } from '../../utils/bash/ast.js'
import { SandboxManager } from '../../utils/sandbox/sandbox-adapter.js'
import { getSettings_DEPRECATED } from '../../utils/settings/settings.js'
import {
  BINARY_HIJACK_VARS,
  bashPermissionRule,
  matchWildcardPattern,
  stripAllLeadingEnvVars,
  stripSafeWrappers,
} from './bashPermissions.js'

type SandboxInput = {
  command?: string
  dangerouslyDisableSandbox?: boolean
}

export function allCommandsExcluded(command: string, patterns: readonly string[]): boolean {
  if (!patterns.length || !command) return false
  // A parse failure must never turn an entire script into one wildcard match.
  try {
    const root = getParserModule()?.parse(command)
    if (!root) return false
    const parsed = parseForSecurityFromAst(command, root)
    return parsed.kind === 'simple' && parsed.commands.length > 0 &&
      parsed.commands.every(part => matchesExcludedCommand(part.text, patterns))
  } catch {
    return false
  }
}

function matchesExcludedCommand(subcommand: string, userExcludedCommands: readonly string[]): boolean {
  const trimmed = subcommand.trim()
  // Also try matching with env var prefixes and wrapper commands stripped, so
  // that `FOO=bar bazel ...` and `timeout 30 bazel ...` match `bazel:*`. Not a
  // permission grant. Keep sensitive environment overrides intact.
  //
  // We iteratively apply both stripping operations until no new candidates are
  // produced (fixed-point), matching the approach in filterRulesByContentsMatchingInput.
  // This handles interleaved patterns like `timeout 300 FOO=bar bazel run`
  // where single-pass composition would fail.
  const candidates = [trimmed]
  const seen = new Set(candidates)
  let startIdx = 0
  while (startIdx < candidates.length) {
    const endIdx = candidates.length
    for (let i = startIdx; i < endIdx; i++) {
      const cmd = candidates[i]!
      const envStripped = stripAllLeadingEnvVars(cmd, BINARY_HIJACK_VARS)
      if (!seen.has(envStripped)) {
        candidates.push(envStripped)
        seen.add(envStripped)
      }
      const wrapperStripped = stripSafeWrappers(cmd)
      if (!seen.has(wrapperStripped)) {
        candidates.push(wrapperStripped)
        seen.add(wrapperStripped)
      }
    }
    startIdx = endIdx
  }

  for (const pattern of userExcludedCommands) {
    const rule = bashPermissionRule(pattern)
    for (const cand of candidates) {
      switch (rule.type) {
        case 'prefix':
          if (cand === rule.prefix || cand.startsWith(rule.prefix + ' ')) {
            return true
          }
          break
        case 'exact':
          if (cand === rule.command) {
            return true
          }
          break
        case 'wildcard':
          if (matchWildcardPattern(rule.pattern, cand)) {
            return true
          }
          break
      }
    }
  }
  return false
}

export function shouldUseSandbox(input: Partial<SandboxInput>): boolean {
  if (!SandboxManager.isSandboxingEnabled()) {
    return false
  }

  // Don't sandbox if explicitly overridden AND unsandboxed commands are allowed by policy
  if (
    input.dangerouslyDisableSandbox &&
    SandboxManager.areUnsandboxedCommandsAllowed()
  ) {
    return false
  }

  if (!input.command) {
    return false
  }

  const excluded = getSettings_DEPRECATED().sandbox?.excludedCommands ?? []
  return !allCommandsExcluded(input.command, excluded)
}
