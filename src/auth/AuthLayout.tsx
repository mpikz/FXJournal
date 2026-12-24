import type { ReactNode } from 'react'
import { CandlestickChart } from 'lucide-react'
import { useAuth } from '../auth/AuthProvider'

export function AuthLayout({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  const { configured } = useAuth()
  return (
    <main className="relative flex min-h-svh items-center justify-center px-4 py-10">
      {/* latar decor */}
      <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute -left-24 -top-24 size-80 rounded-full bg-shell/25 blur-3xl" />
        <div className="absolute -bottom-28 -right-20 size-96 rounded-full bg-lime/30 blur-3xl" />
        <div className="absolute right-10 top-16 hidden size-28 rotate-12 rounded-3xl border-2 border-plum/10 md:block" />
        <div className="absolute bottom-24 left-16 hidden size-20 -rotate-6 rounded-2xl border-2 border-plum/10 md:block" />
      </div>
      <div className="relative w-full max-w-[420px]">
        <div className="mb-6 flex items-center gap-2.5">
          <span className="grid size-11 place-items-center rounded-2xl bg-plum text-lime shadow-lg">
            <CandlestickChart className="size-6" aria-hidden />
          </span>
          <div>
            <p className="text-lg font-extrabold leading-none tracking-tight">FXJournal</p>
            <p className="mt-1 text-xs muted">Jurnal forex &amp; XAUUSD</p>
          </div>
        </div>
        <div className="card p-6 md:p-8">
          <h1 className="text-2xl font-extrabold tracking-tight">{title}</h1>
          {subtitle && <p className="mt-1 text-sm muted">{subtitle}</p>}
          {!configured && (
            <p className="mt-4 rounded-xl bg-loss/20 px-3 py-2 text-xs font-semibold text-plum dark:text-loss">
              Supabase belum dikonfigurasi. Isi VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY di .env
              (lihat .env.example) lalu restart dev server.
            </p>
          )}
          <div className="mt-6">{children}</div>
        </div>
        <p className="mt-4 text-center text-[11px] faint">
          Order tetap dieksekusi di MT5. FXJournal hanya mencatat dan mengevaluasi.
        </p>
      </div>
    </main>
  )
}
