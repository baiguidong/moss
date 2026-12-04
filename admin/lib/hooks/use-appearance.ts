import { useLayoutEffect, useSyncExternalStore } from 'react'
import { useAuth } from './use-auth'

export type Appearance = 'system' | 'light' | 'dark'
const preferenceChanged = 'moss-admin-appearance-changed'

function subscribe(notify: () => void) {
  window.addEventListener('storage', notify)
  window.addEventListener(preferenceChanged, notify)
  return () => {
    window.removeEventListener('storage', notify)
    window.removeEventListener(preferenceChanged, notify)
  }
}

export function useAppearance() {
  const { user } = useAuth()
  const key = user && `moss.admin.appearance.${user.orgId}.${user.id}`
  const mode = useSyncExternalStore(subscribe, (): Appearance => {
    const saved = key && localStorage.getItem(key)
    return saved === 'dark' || saved === 'light' ? saved : 'system'
  })
  function setMode(value: Appearance) {
    if (!key) return
    localStorage.setItem(key, value)
    window.dispatchEvent(new Event(preferenceChanged))
  }
  return { mode, setMode }
}

export function useApplyAppearance(mode: Appearance) {
  useLayoutEffect(() => {
    const system = window.matchMedia('(prefers-color-scheme: dark)')
    function apply() {
      const dark = mode === 'dark' || (mode === 'system' && system.matches)
      document.documentElement.classList.toggle('dark', dark)
      document.documentElement.style.colorScheme = dark ? 'dark' : 'light'
    }
    apply()
    if (mode !== 'system') return
    system.addEventListener('change', apply)
    return () => system.removeEventListener('change', apply)
  }, [mode])
}
