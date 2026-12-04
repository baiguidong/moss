'use client'

import { Toaster } from '@/components/ui/sonner'
import { AuthProvider } from '@/lib/hooks/use-auth'

import { useAppearance, useApplyAppearance } from '@/lib/hooks/use-appearance'

function AppearanceToaster() {
  const { mode } = useAppearance()
  useApplyAppearance(mode)
  return <Toaster theme={mode} position="top-right" richColors />
}

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <AuthProvider>
      {children}
      <AppearanceToaster />
    </AuthProvider>
  )
}
