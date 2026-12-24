import {
  type EditableSettingSource,
  getEnabledSettingSources,
  type SettingSource,
} from '../settings/constants.js'
import {
  getSettingsForSource,
  updateSettingsForSource,
} from '../settings/settings.js'
import type { SettingsJson } from '../settings/types.js'
import type {
  PermissionBehavior,
  PermissionRule,
  PermissionRuleSource,
  PermissionRuleValue,
} from './PermissionRule.js'
import {
  permissionRuleValueFromString,
  permissionRuleValueToString,
} from './permissionRuleParser.js'

/**
 * Returns true if allowManagedPermissionRulesOnly is enabled in managed settings (policySettings).
 * When enabled, only permission rules from managed settings are respected.
 */
export function shouldAllowManagedPermissionRulesOnly(): boolean {
  return (
    getSettingsForSource('policySettings')?.allowManagedPermissionRulesOnly ===
    true
  )
}

/**
 * Returns true if "always allow" options should be shown in permission prompts.
 * When allowManagedPermissionRulesOnly is enabled, these options are hidden.
 */
export function shouldShowAlwaysAllowOptions(): boolean {
  return !shouldAllowManagedPermissionRulesOnly()
}

const SUPPORTED_RULE_BEHAVIORS = [
  'allow',
  'deny',
  'ask',
] as const satisfies PermissionBehavior[]

/**
 * Converts permissions JSON to an array of PermissionRule objects
 * @param data The parsed permissions data
 * @param source The source of these rules
 * @returns Array of PermissionRule objects
 */
function settingsJsonToRules(
  data: SettingsJson | null,
  source: PermissionRuleSource,
): PermissionRule[] {
  if (!data || !data.permissions) {
    return []
  }

  const { permissions } = data
  const rules: PermissionRule[] = []
  for (const behavior of SUPPORTED_RULE_BEHAVIORS) {
    const behaviorArray = permissions[behavior]
    if (behaviorArray) {
      for (const ruleString of behaviorArray) {
        rules.push({
          source,
          ruleBehavior: behavior,
          ruleValue: permissionRuleValueFromString(ruleString),
        })
      }
    }
  }
  return rules
}

/**
 * Loads all permission rules from all relevant sources (managed and project settings)
 * @returns Array of all permission rules
 */
export function loadAllPermissionRulesFromDisk(): PermissionRule[] {
  // If allowManagedPermissionRulesOnly is set, only use managed permission rules
  if (shouldAllowManagedPermissionRulesOnly()) {
    return getPermissionRulesForSource('policySettings')
  }

  // Otherwise, load from all enabled sources (backwards compatible)
  const rules: PermissionRule[] = []

  for (const source of getEnabledSettingSources()) {
    rules.push(...getPermissionRulesForSource(source))
  }
  return rules
}

/**
 * Loads permission rules from a specific source
 * @param source The source to load from
 * @returns Array of permission rules from that source
 */
export function getPermissionRulesForSource(
  source: SettingSource,
): PermissionRule[] {
  const settingsData = getSettingsForSource(source)
  return settingsJsonToRules(settingsData, source)
}

export type PermissionRuleFromEditableSettings = PermissionRule & {
  source: EditableSettingSource
}

// Editable sources that can be modified (excludes policySettings and flagSettings)
const EDITABLE_SOURCES: EditableSettingSource[] = [
  'userSettings',
  'projectSettings',
  'localSettings',
]

/**
 * Deletes a rule from the project permissions file
 * @param rule The rule to delete
 * @returns Whether a matching rule was removed.
 */
export function deletePermissionRuleFromSettings(
  rule: PermissionRuleFromEditableSettings,
): boolean {
  // Runtime check to ensure source is actually editable
  if (!EDITABLE_SOURCES.includes(rule.source as EditableSettingSource)) {
    return false
  }

  const ruleString = permissionRuleValueToString(rule.ruleValue)
  const result = updatePermissionList(rule.source, rule.ruleBehavior, entries => {
    const remaining = entries.filter(raw => normalizeRule(raw) !== ruleString)
    return remaining.length === entries.length ? null : remaining
  })
  return result === 'changed'
}

// Compare canonical tool names, keeping the original spelling in the file.
function normalizeRule(raw: string): string {
  return permissionRuleValueToString(permissionRuleValueFromString(raw))
}

export function updatePermissionList(
  source: EditableSettingSource,
  key: PermissionBehavior | 'additionalDirectories',
  edit: (entries: string[]) => string[] | null,
): 'changed' | 'unchanged' | 'failed' {
  let changed = false
  const { error } = updateSettingsForSource(source, current => {
    const permissions = current.permissions
    // Raw fallback data can contain malformed values. Never overwrite those.
    if (
      Array.isArray(current) ||
      (permissions !== undefined &&
        (!permissions || typeof permissions !== 'object' || Array.isArray(permissions)))
    ) {
      throw new Error('Invalid permissions object')
    }
    const entries = permissions?.[key]
    if (
      entries !== undefined &&
      (!Array.isArray(entries) || entries.some(entry => typeof entry !== 'string'))
    ) {
      throw new Error(`Invalid permissions.${key} list`)
    }
    const next = edit(entries ?? [])
    if (!next) return null
    changed = true
    return { permissions: { [key]: next } }
  })
  if (error) return 'failed'
  return changed ? 'changed' : 'unchanged'
}

/**
 * Adds rules to the project permissions file
 * @param ruleValues The rule values to add
 * @returns Whether the requested rules are already present or were added.
 */
export function addPermissionRulesToSettings(
  {
    ruleValues,
    ruleBehavior,
  }: {
    ruleValues: PermissionRuleValue[]
    ruleBehavior: PermissionBehavior
  },
  source: EditableSettingSource,
): boolean {
  // When allowManagedPermissionRulesOnly is enabled, don't persist new permission rules
  if (shouldAllowManagedPermissionRulesOnly()) {
    return false
  }

  if (ruleValues.length < 1) {
    // No rules to add
    return true
  }

  const ruleStrings = ruleValues.map(permissionRuleValueToString)
  return updatePermissionList(source, ruleBehavior, existing => {
    const known = new Set(existing.map(normalizeRule))
    const additions = ruleStrings.filter(rule => !known.has(rule))
    return additions.length ? [...existing, ...additions] : null
  }) !== 'failed'
}
