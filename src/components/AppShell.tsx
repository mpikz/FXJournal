import { useState } from 'react'
import {
  BookOpen,
  Calculator,
  CandlestickChart,
  DatabaseBackup,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  PlusCircle,
  Settings2,
  Sun,
  Target,
  Wallet,
  X,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import { useTheme } from '../theme/ThemeProvider'

// Preferensi lebar sidebar disimpan di localStorage.
function readSidebarPref(): boolean {
  try {
    return localStorage.getItem('fxj-sidebar') !== 'collapsed'
  } catch {
    return true
  }
}

interface NavItem {
  to: string
  label: string
  icon: LucideIcon
  end?: boolean
}

const MAIN: NavItem[] = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/jurnal', label: 'Jurnal', icon: BookOpen },
  { to: '/trade/baru', label: 'Input Trade', icon: PlusCircle },
  { to: '/riwayat', label: 'Riwayat', icon: History },
  { to: '/evaluasi', label: 'Evaluasi', icon: Target },
]

const TOOLS: NavItem[] = [
  { to: '/kalkulator', label: 'Kalkulator Lot', icon: Calculator },
  { to: '/akun', label: 'Akun', icon: Wallet },
]

function NavRow({ item, expanded }: { item: NavItem; expanded: boolean }) {
  const Icon = item.icon
  return (
    <NavLink
      to={item.to}
      end={item.end}
      className={({ isActive }) =>
        `group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition ${
          expanded ? '' : 'justify-center'
        } ${
          isActive
            ? 'bg-plum text-white shadow-md dark:bg-lime dark:text-plum'
            : 'text-white/85 hover:bg-white/10 hover:text-white'
        }`
      }
    >
      <Icon className="size-5 shrink-0" aria-hidden />
      {expanded && <span>{item.label}</span>}
      {!expanded && (
        <span
          role="tooltip"
          className="pointer-events-none absolute left-full z-30 ml-2 hidden whitespace-nowrap rounded-lg bg-plum px-2.5 py-1 text-xs font-semibold text-white shadow-lg group-hover:block group-focus-visible:block"
        >
          {item.label}
        </span>
      )}
    </NavLink>
  )
}

export function AppShell() {
  const { signOut } = useAuth()
  const { theme, toggle } = useTheme()
  const navigate = useNavigate()
  const location = useLocation()
  const [expanded, setExpanded] = useState(readSidebarPref)
  const [moreOpen, setMoreOpen] = useState(false)
  const moreActive = ['/kalkulator', '/akun', '/data'].includes(location.pathname)

  function toggleSidebar() {
    setExpanded((v) => {
      const next = !v
      try {
        localStorage.setItem('fxj-sidebar', next ? 'expanded' : 'collapsed')
      } catch {
        // storage tidak tersedia: state tetap jalan di sesi ini
      }
      return next
    })
  }

  return (
    <div className="min-h-svh">
      {/* Sidebar desktop: ikon dengan tooltip saat diciutkan */}
      <aside
        className={`fixed inset-y-0 left-0 z-30 hidden flex-col gap-6 bg-shell px-3 py-5 transition-[width] duration-200 md:flex ${
          expanded ? 'w-[248px] items-stretch' : 'w-[76px] items-center'
        }`}
      >
        <div className={`flex w-full items-center gap-2 ${expanded ? 'justify-between' : 'flex-col'}`}>
          <NavLink to="/" className="flex items-center gap-2.5 text-white" aria-label="FXJournal">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-plum text-lime">
              <CandlestickChart className="size-5" aria-hidden />
            </span>
            {expanded && <span className="text-lg font-extrabold tracking-tight">FXJournal</span>}
          </NavLink>
          <button
            type="button"
            onClick={toggleSidebar}
            aria-label={expanded ? 'Ciutkan sidebar' : 'Lebarkan sidebar'}
            aria-expanded={expanded}
            className="group relative grid size-9 shrink-0 place-items-center rounded-xl text-white/80 transition hover:bg-white/10 hover:text-white"
          >
            {expanded ? <PanelLeftClose className="size-5" aria-hidden /> : <PanelLeftOpen className="size-5" aria-hidden />}
            {!expanded && (
              <span
                role="tooltip"
                className="pointer-events-none absolute left-full z-30 ml-2 hidden whitespace-nowrap rounded-lg bg-plum px-2.5 py-1 text-xs font-semibold text-white shadow-lg group-hover:block group-focus-visible:block"
              >
                Lebarkan sidebar
              </span>
            )}
          </button>
        </div>

        <nav className="flex w-full flex-1 flex-col gap-1" aria-label="Navigasi utama">
          {MAIN.map((i) => (
            <NavRow key={i.to} item={i} expanded={expanded} />
          ))}
          {expanded && (
            <p className="mt-4 px-3 text-[10px] font-bold uppercase tracking-widest text-white/50">Perangkat</p>
          )}
          {TOOLS.map((i) => (
            <NavRow key={i.to} item={i} expanded={expanded} />
          ))}
        </nav>

        <div className="flex w-full flex-col gap-1 border-t border-white/15 pt-3">
          <button
            type="button"
            onClick={toggle}
            className={`group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold text-white/85 transition hover:bg-white/10 hover:text-white ${
              expanded ? '' : 'justify-center'
            }`}
          >
            {theme === 'light' ? <Moon className="size-5 shrink-0" aria-hidden /> : <Sun className="size-5 shrink-0" aria-hidden />}
            {expanded && <span>{theme === 'light' ? 'Mode Gelap' : 'Mode Terang'}</span>}
            {!expanded && (
              <span
                role="tooltip"
                className="pointer-events-none absolute left-full z-30 ml-2 hidden whitespace-nowrap rounded-lg bg-plum px-2.5 py-1 text-xs font-semibold text-white shadow-lg group-hover:block group-focus-visible:block"
              >
                {theme === 'light' ? 'Mode Gelap' : 'Mode Terang'}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={async () => {
              await signOut()
              navigate('/login')
            }}
            className={`group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold text-white/85 transition hover:bg-white/10 hover:text-white ${
              expanded ? '' : 'justify-center'
            }`}
          >
            <LogOut className="size-5 shrink-0" aria-hidden />
            {expanded && <span>Keluar</span>}
            {!expanded && (
              <span
                role="tooltip"
                className="pointer-events-none absolute left-full z-30 ml-2 hidden whitespace-nowrap rounded-lg bg-plum px-2.5 py-1 text-xs font-semibold text-white shadow-lg group-hover:block group-focus-visible:block"
              >
                Keluar
              </span>
            )}
          </button>
        </div>
      </aside>

      {/* Top bar */}
      <div className={`transition-[padding] duration-200 ${expanded ? 'md:pl-[248px]' : 'md:pl-[76px]'}`}>
        <header className="sticky top-0 z-20 border-b border-[var(--app-border)] bg-[var(--app-bg)]/85 backdrop-blur">
          <div className="flex h-16 items-center justify-between gap-3 px-4 md:px-8">
            <div className="flex items-center gap-2 text-sm font-semibold muted">
              <Settings2 className="size-4" aria-hidden />
              <span className="hidden sm:inline">Jurnal Forex &amp; XAUUSD</span>
              <span className="sm:hidden">FXJournal</span>
            </div>
            <div className="flex items-center gap-2">
              <Link to="/data" className="btn-ghost hidden !px-3 !py-2 text-xs sm:inline-flex" aria-label="Export / Import data">
                <DatabaseBackup className="size-4" aria-hidden /> Data
              </Link>
              <button type="button" className="btn-ghost !px-3 !py-2 md:hidden" onClick={toggle} aria-label="Ganti tema">
                {theme === 'light' ? <Moon className="size-4" aria-hidden /> : <Sun className="size-4" aria-hidden />}
              </button>
              <button type="button" className="btn-lime !py-2 text-xs md:text-sm" onClick={() => navigate('/trade/baru')}>
                <PlusCircle className="size-4" aria-hidden />
                Catat Trade
              </button>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl px-4 pb-28 pt-6 md:px-8 md:pb-12">
          <Outlet />
        </main>
      </div>

      {/* Bottom nav mobile */}
      <nav
        className="fixed inset-x-0 bottom-0 z-30 flex items-stretch justify-around border-t border-[var(--app-border)] bg-[var(--app-surface)]/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
        aria-label="Navigasi bawah"
      >
        {MAIN.map((item) => {
          const Icon = item.icon
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `flex min-w-0 flex-1 flex-col items-center gap-1 px-1 py-2.5 text-[10px] font-bold ${
                  isActive ? 'text-plum dark:text-lime' : 'muted'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <span
                    className={`grid h-8 w-12 place-items-center rounded-full transition ${
                      isActive ? 'bg-lime text-plum' : ''
                    }`}
                  >
                    <Icon className="size-5" aria-hidden />
                  </span>
                  <span className="truncate">{item.label}</span>
                </>
              )}
            </NavLink>
          )
        })}
        <button
          type="button"
          onClick={() => setMoreOpen(true)}
          aria-haspopup="dialog"
          aria-expanded={moreOpen}
          className={`flex min-w-0 flex-1 flex-col items-center gap-1 px-1 py-2.5 text-[10px] font-bold ${
            moreActive ? 'text-plum dark:text-lime' : 'muted'
          }`}
        >
          <span
            className={`grid h-8 w-12 place-items-center rounded-full transition ${
              moreActive ? 'bg-lime text-plum' : ''
            }`}
          >
            <Menu className="size-5" aria-hidden />
          </span>
          <span className="truncate">Lainnya</span>
        </button>
      </nav>

      {/* Menu bawah mobile: akses Kalkulator, Akun, Data, tema, keluar */}
      {moreOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end bg-plum/45 backdrop-blur-sm md:hidden"
          role="presentation"
          onClick={() => setMoreOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Menu lainnya"
            className="reveal w-full rounded-t-3xl border-t border-[var(--app-border)] bg-[var(--app-surface)] p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between">
              <p className="text-sm font-extrabold">Lainnya</p>
              <button
                type="button"
                className="btn-ghost !px-2.5 !py-1.5 text-xs"
                onClick={() => setMoreOpen(false)}
                aria-label="Tutup menu lainnya"
              >
                <X className="size-4" aria-hidden /> Tutup
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Link to="/kalkulator" onClick={() => setMoreOpen(false)} className="btn-ghost justify-start">
                <Calculator className="size-4" aria-hidden /> Kalkulator Lot
              </Link>
              <Link to="/akun" onClick={() => setMoreOpen(false)} className="btn-ghost justify-start">
                <Wallet className="size-4" aria-hidden /> Akun
              </Link>
              <Link to="/data" onClick={() => setMoreOpen(false)} className="btn-ghost justify-start">
                <DatabaseBackup className="size-4" aria-hidden /> Data
              </Link>
              <button type="button" onClick={toggle} className="btn-ghost justify-start">
                {theme === 'light' ? (
                  <Moon className="size-4" aria-hidden />
                ) : (
                  <Sun className="size-4" aria-hidden />
                )}
                {theme === 'light' ? 'Mode Gelap' : 'Mode Terang'}
              </button>
            </div>
            <button
              type="button"
              onClick={async () => {
                setMoreOpen(false)
                await signOut()
                navigate('/login')
              }}
              className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl border border-loss/40 px-4 py-2.5 text-sm font-bold text-[#c2483d] transition active:scale-[0.98] dark:text-loss"
            >
              <LogOut className="size-4" aria-hidden /> Keluar
            </button>
          </div>
        </div>
      )}
    </div>
  )
}