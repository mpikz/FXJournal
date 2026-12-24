import { Link } from 'react-router-dom'

export function NotFoundPage() {
  return (
    <main className="grid min-h-svh place-items-center px-4 text-center">
      <div>
        <p className="text-6xl font-black text-shell">404</p>
        <h1 className="mt-2 text-xl font-extrabold">Halaman tidak ditemukan</h1>
        <p className="mt-1 text-sm muted">Mungkin tautannya salah atau halaman sudah dipindah.</p>
        <Link to="/" className="btn-primary mt-6">
          Ke Dashboard
        </Link>
      </div>
    </main>
  )
}
