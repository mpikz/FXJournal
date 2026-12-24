import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../auth/AuthProvider'
import { AuthLayout } from '../../auth/AuthLayout'
import { Field, Spinner } from '../../components/ui'

export function ForgotPasswordPage() {
  const { resetPassword } = useAuth()
  const [email, setEmail] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setBusy(true)
    try {
      await resetPassword(email.trim())
      setSent(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengirim email reset')
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthLayout title="Reset password" subtitle="Kami kirim tautan reset ke email kamu.">
      {sent ? (
        <div className="space-y-4">
          <p className="rounded-xl bg-lime/50 px-3 py-2 text-sm font-semibold text-plum">
            Email reset terkirim ke {email}. Cek inbox/spam lalu ikuti tautannya.
          </p>
          <Link to="/login" className="btn-ghost w-full">
            Kembali ke halaman masuk
          </Link>
        </div>
      ) : (
        <form onSubmit={onSubmit} className="space-y-4">
          <Field label="Email" htmlFor="forgot-email">
            <input
              id="forgot-email"
              className="app-input"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="kamu@email.com"
              autoComplete="email"
            />
          </Field>
          {error && (
            <p className="rounded-xl bg-loss/20 px-3 py-2 text-xs font-semibold text-plum dark:text-loss">{error}</p>
          )}
          <button type="submit" className="btn-primary w-full" disabled={busy}>
            {busy && <Spinner className="size-4" />}
            Kirim tautan reset
          </button>
          <Link to="/login" className="block text-center text-sm muted hover:underline">
            Kembali ke halaman masuk
          </Link>
        </form>
      )}
    </AuthLayout>
  )
}

export function UpdatePasswordPage() {
  const { updatePassword } = useAuth()
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)
  const [busy, setBusy] = useState(false)

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    if (password.length < 8) return setError('Password minimal 8 karakter')
    if (password !== confirm) return setError('Konfirmasi password tidak sama')
    setBusy(true)
    try {
      await updatePassword(password)
      setDone(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan password')
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthLayout title="Password baru" subtitle="Masukkan password baru untuk akun kamu.">
      {done ? (
        <div className="space-y-4">
          <p className="rounded-xl bg-lime/50 px-3 py-2 text-sm font-semibold text-plum">Password berhasil diperbarui.</p>
          <Link to="/login" className="btn-primary w-full">
            Masuk
          </Link>
        </div>
      ) : (
        <form onSubmit={onSubmit} className="space-y-4">
          <Field label="Password baru" htmlFor="new-pass">
            <input
              id="new-pass"
              className="app-input"
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="new-password"
            />
          </Field>
          <Field label="Ulangi password" htmlFor="new-pass2">
            <input
              id="new-pass2"
              className="app-input"
              type="password"
              required
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              autoComplete="new-password"
            />
          </Field>
          {error && (
            <p className="rounded-xl bg-loss/20 px-3 py-2 text-xs font-semibold text-plum dark:text-loss">{error}</p>
          )}
          <button type="submit" className="btn-primary w-full" disabled={busy}>
            {busy && <Spinner className="size-4" />}
            Simpan password
          </button>
        </form>
      )}
    </AuthLayout>
  )
}
