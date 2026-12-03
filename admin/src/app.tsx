import { Suspense, lazy } from 'react'
import { Navigate, Route, Routes, useParams } from 'react-router-dom'
import { Loader2 } from 'lucide-react'
import { DashboardShell } from './layouts/dashboard-shell'

const LoginPage = lazy(() => import('./pages/login-page'))
const DashboardPage = lazy(() => import('./pages/dashboard-page'))
const SessionsPage = lazy(() => import('./pages/computers-page'))
const UsersPage = lazy(() => import('./pages/users-page'))
const UsagePage = lazy(() => import('./pages/usage-page'))
const SystemSettingsPage = lazy(() => import('./pages/system-settings-page'))
const ServerAppsPage = lazy(() => import('./pages/server-apps-page'))
const ManagedResourcesPage = lazy(() => import('./pages/managed-resources-page'))

function RouteLoader() {
  return (
    <div className="flex min-h-[320px] items-center justify-center">
      <Loader2 className="size-8 animate-spin text-muted-foreground" />
    </div>
  )
}

function SuspendedRoute({ children }: { children: React.ReactNode }) {
  return <Suspense fallback={<RouteLoader />}>{children}</Suspense>
}

function SessionDetailRoute() {
  const { id } = useParams<{ id: string }>()

  if (!id) {
    return <Navigate to="/sessions" replace />
  }

  return <Navigate to="/computers" replace />
}

export default function App() {
  return (
    <Routes>
      <Route
        path="/login"
        element={
          <SuspendedRoute>
            <LoginPage />
          </SuspendedRoute>
        }
      />
      <Route element={<DashboardShell />}>
        <Route
          index
          element={
            <SuspendedRoute>
              <DashboardPage />
            </SuspendedRoute>
          }
        />
        <Route
          path="/usage"
          element={<SuspendedRoute><UsagePage /></SuspendedRoute>}
        />
        <Route
          path="/users"
          element={
            <SuspendedRoute>
              <UsersPage />
            </SuspendedRoute>
          }
        />
        <Route
          path="/computers"
          element={
            <SuspendedRoute>
              <SessionsPage />
            </SuspendedRoute>
          }
        />
        <Route
          path="/sessions/:id"
          element={
            <SuspendedRoute>
              <SessionDetailRoute />
            </SuspendedRoute>
          }
        />
        <Route
          path="/settings"
          element={
            <SuspendedRoute>
              <SystemSettingsPage />
            </SuspendedRoute>
          }
        />
        <Route path="/server-apps" element={<SuspendedRoute><ServerAppsPage /></SuspendedRoute>} />
        <Route
          path="/managed-resources"
          element={
            <SuspendedRoute>
              <ManagedResourcesPage />
            </SuspendedRoute>
          }
        />
      </Route>
      <Route path="/sessions" element={<Navigate to="/computers" replace />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
