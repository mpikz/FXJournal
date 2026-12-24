import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../../auth/AuthProvider'
import { AuthLayout } from '../../auth/AuthLayout'
import { Field, Spinner } from '../../components/ui'

export function RegisterPage() {
  const { signUp } = useAuth()
  const navigate = useNavigate()
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setNotice(null)
    if (password.length < 8) {
      setError('Password minimal 8 karakter')
      return
    }
    setBusy(true)
    try {
      const { needsConfirm } = await signUp(email.trim(), password, fullName.trim())
      if (needsConfirm) {
        setNotice('Cek email kamu untuk konfirmasi, lalu masuk.')
      } else {
        navigate('/', { replace: true })
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mendaftar')
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthLayout title="Daftar" subtitle="Buat akun untuk mulai mencatat trade.">
      <form onSubmit={onSubmit} className="space-y-4">
        <Field label="Nama" htmlFor="reg-name">
          <input
            id="reg-name"
            className="app-input"
            required
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="Nama kamu"
            autoComplete="name"
          />
        </Field>
        <Field label="Email" htmlFor="reg-email">
          <input
            id="reg-email"
            className="app-input"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="kamu@email.com"
            autoComplete="email"
          />
        </Field>
        <Field label="Password" hint="Minimal 8 karakter." htmlFor="reg-password">
          <input
            id="reg-password"
            className="app-input"
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
            autoComplete="new-password"
          />
        </Field>
        {error && <p className="rounded-xl bg-loss/20 px-3 py-2 text-xs font-semibold text-plum dark:text-loss">{error}</p>}
        {notice && <p className="rounded-xl bg-lime/50 px-3 py-2 text-xs font-semibold text-plum">{notice}</p>}
        <button type="submit" className="btn-primary w-full" disabled={busy}>
          {busy && <Spinner className="size-4" />}
          Daftar
        </button>
      </form>
      <p className="mt-5 text-sm muted">
        Sudah punya akun?{' '}
        <Link to="/login" className="font-semibold text-shell hover:underline">
          Masuk
        </Link>
      </p>
    </AuthLayout>
  )
}
