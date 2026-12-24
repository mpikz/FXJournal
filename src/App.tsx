import { lazy, Suspense } from 'react'
import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom'
import { useAuth } from './auth/AuthProvider'
import { AppShell } from './components/AppShell'
import { ErrorBoundary } from './components/ErrorBoundary'
import { LoadingState } from './components/ui'
import { LoginPage } from './pages/auth/LoginPage'
import { RegisterPage } from './pages/auth/RegisterPage'
import { ForgotPasswordPage, UpdatePasswordPage } from './pages/auth/ForgotPasswordPage'
import { NotFoundPage } from './pages/NotFoundPage'

// Halaman berat (Recharts dll) dimuat terpisah per route.
const DashboardPage = lazy(() => import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage })))
const JournalPage = lazy(() => import('./pages/JournalPage').then((m) => ({ default: m.JournalPage })))
const TradeFormPage = lazy(() => import('./pages/TradeFormPage').then((m) => ({ default: m.TradeFormPage })))
const HistoryPage = lazy(() => import('./pages/HistoryPage').then((m) => ({ default: m.HistoryPage })))
const EvaluationPage = lazy(() => import('./pages/EvaluationPage').then((m) => ({ default: m.EvaluationPage })))
const CalculatorPage = lazy(() => import('./pages/CalculatorPage').then((m) => ({ default: m.CalculatorPage })))
const AccountsPage = lazy(() => import('./pages/AccountsPage').then((m) => ({ default: m.AccountsPage })))
const DataPage = lazy(() => import('./pages/DataPage').then((m) => ({ default: m.DataPage })))

function RequireAuth() {
  const { session, loading } = useAuth()
  const location = useLocation()
  if (loading) {
    return (
      <div className="grid min-h-svh place-items-center">
        <LoadingState label="Menyiapkan sesi…" />
      </div>
    )
  }
  if (!session) return <Navigate to="/login" replace state={{ from: location.pathname }} />
  return <Outlet />
}

function RedirectIfAuth() {
  const { session, loading } = useAuth()
  if (loading) return null
  if (session) return <Navigate to="/" replace />
  return <Outlet />
}

const lazyPage = (el: React.ReactNode) => (
  <Suspense fallback={<LoadingState label="Memuat halaman…" />}>{el}</Suspense>
)

export default function App() {
  return (
    <ErrorBoundary>
      <Routes>
        <Route element={<RedirectIfAuth />}>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/daftar" element={<RegisterPage />} />
          <Route path="/lupa-password" element={<ForgotPasswordPage />} />
        </Route>
        <Route path="/reset-password" element={<UpdatePasswordPage />} />

        <Route element={<RequireAuth />}>
          <Route element={<AppShell />}>
            <Route index element={lazyPage(<DashboardPage />)} />
            <Route path="/jurnal" element={lazyPage(<JournalPage />)} />
            <Route path="/trade/baru" element={lazyPage(<TradeFormPage />)} />
            <Route path="/trade/:id" element={lazyPage(<TradeFormPage />)} />
            <Route path="/riwayat" element={lazyPage(<HistoryPage />)} />
            <Route path="/evaluasi" element={lazyPage(<EvaluationPage />)} />
            <Route path="/kalkulator" element={lazyPage(<CalculatorPage />)} />
            <Route path="/akun" element={lazyPage(<AccountsPage />)} />
            <Route path="/data" element={lazyPage(<DataPage />)} />
          </Route>
        </Route>
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </ErrorBoundary>
  )
}
