import type { SettingSource } from './constants.js'
import type { SettingsJson } from './types.js'
import type { SettingsWithErrors, ValidationError } from './validation.js'
import { getSessionIdContext } from '../sessionIdContext.js'

type SettingsCacheSlot = {
  sessionSettingsCache: SettingsWithErrors | null
  perSourceCache: Map<SettingSource, SettingsJson | null>
  parseFileCache: Map<string, ParsedSettings>
  pluginSettingsBase: Record<string, unknown> | undefined
}

function createSettingsCacheSlot(): SettingsCacheSlot {
  return {
    sessionSettingsCache: null,
    perSourceCache: new Map(),
    parseFileCache: new Map(),
    pluginSettingsBase: undefined,
  }
}

const globalSettingsCacheSlot = createSettingsCacheSlot()
const sessionSettingsCacheSlots = new Map<string, SettingsCacheSlot>()

function settingsCacheSlot(): SettingsCacheSlot {
  const sessionId = getSessionIdContext()
  if (!sessionId) {
    return globalSettingsCacheSlot
  }

  let slot = sessionSettingsCacheSlots.get(sessionId)
  if (!slot) {
    slot = createSettingsCacheSlot()
    sessionSettingsCacheSlots.set(sessionId, slot)
  }
  return slot
}

export function getSessionSettingsCache(): SettingsWithErrors | null {
  return settingsCacheSlot().sessionSettingsCache
}

export function setSessionSettingsCache(value: SettingsWithErrors): void {
  settingsCacheSlot().sessionSettingsCache = value
}

/**
 * Per-source cache for getSettingsForSource. Invalidated alongside the
 * merged sessionSettingsCache — same resetSettingsCache() triggers
 * (settings write, --add-dir, plugin init, hooks refresh).
 */

export function getCachedSettingsForSource(
  source: SettingSource,
): SettingsJson | null | undefined {
  const perSourceCache = settingsCacheSlot().perSourceCache
  // undefined = cache miss; null = cached "no settings for this source"
  return perSourceCache.has(source) ? perSourceCache.get(source) : undefined
}

export function setCachedSettingsForSource(
  source: SettingSource,
  value: SettingsJson | null,
): void {
  settingsCacheSlot().perSourceCache.set(source, value)
}

/**
 * Path-keyed cache for parseSettingsFile. Both getSettingsForSource and
 * loadSettingsFromDisk call parseSettingsFile on the same paths during
 * startup — this dedupes the disk read + zod parse.
 */
export type ParsedSettings = {
  settings: SettingsJson | null
  errors: ValidationError[]
  rejectedSandbox?: { required: boolean; field: string }
}

export function getCachedParsedFile(path: string): ParsedSettings | undefined {
  return settingsCacheSlot().parseFileCache.get(path)
}

export function setCachedParsedFile(path: string, value: ParsedSettings): void {
  settingsCacheSlot().parseFileCache.set(path, value)
}

function resetSlot(slot: SettingsCacheSlot): void {
  slot.sessionSettingsCache = null
  slot.perSourceCache.clear()
  slot.parseFileCache.clear()
}

export function resetCurrentSessionSettingsCache(): void {
  resetSlot(settingsCacheSlot())
}

export function resetSettingsCache(): void {
  resetSlot(globalSettingsCacheSlot)
  for (const slot of sessionSettingsCacheSlots.values()) resetSlot(slot)
}

/**
 * Plugin settings base layer for the settings cascade.
 * pluginLoader writes here after loading plugins;
 * loadSettingsFromDisk reads it as the lowest-priority base.
 */
export function getPluginSettingsBase(): Record<string, unknown> | undefined {
  return settingsCacheSlot().pluginSettingsBase
}

export function setPluginSettingsBase(
  settings: Record<string, unknown> | undefined,
): void {
  settingsCacheSlot().pluginSettingsBase = settings
}

export function clearPluginSettingsBase(): void {
  globalSettingsCacheSlot.pluginSettingsBase = undefined
  for (const slot of sessionSettingsCacheSlots.values()) {
    slot.pluginSettingsBase = undefined
  }
}

export function discardSessionSettingsCache(sessionId: string): void {
  sessionSettingsCacheSlots.delete(sessionId)
}
