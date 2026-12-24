import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../../auth/AuthProvider'
import { AuthLayout } from '../../auth/AuthLayout'
import { Field, Spinner } from '../../components/ui'

export function LoginPage() {
  const { signIn } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const from = (location.state as { from?: string } | null)?.from
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setBusy(true)
    try {
      await signIn(email.trim(), password)
      navigate(from && from !== '/login' ? from : '/', { replace: true })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal masuk')
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthLayout title="Masuk" subtitle="Lanjutkan jurnal trading kamu.">
      <form onSubmit={onSubmit} className="space-y-4">
        <Field label="Email" htmlFor="login-email">
          <input
            id="login-email"
            className="app-input"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="kamu@email.com"
          />
        </Field>
        <Field label="Password" htmlFor="login-password">
          <input
            id="login-password"
            className="app-input"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
          />
        </Field>
        {error && <p className="rounded-xl bg-loss/20 px-3 py-2 text-xs font-semibold text-plum dark:text-loss">{error}</p>}
        <button type="submit" className="btn-primary w-full" disabled={busy}>
          {busy && <Spinner className="size-4" />}
          Masuk
        </button>
      </form>
      <div className="mt-5 flex items-center justify-between text-sm">
        <Link to="/daftar" className="font-semibold text-shell hover:underline">
          Daftar akun
        </Link>
        <Link to="/lupa-password" className="muted hover:underline">
          Lupa password?
        </Link>
      </div>
    </AuthLayout>
  )
}
