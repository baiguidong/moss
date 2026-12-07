import { useLayoutEffect, useSyncExternalStore } from 'react'
import { useAuth } from './use-auth'

export type Appearance = 'light' | 'dark'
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
    return saved === 'dark' ? 'dark' : 'light'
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
    document.documentElement.classList.toggle('dark', mode === 'dark')
    document.documentElement.style.colorScheme = mode
  }, [mode])
}
