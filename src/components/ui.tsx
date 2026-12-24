import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { AlertTriangle, CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight, Inbox, Loader2 } from 'lucide-react'
import { formatWibInput, parseWibInput, wibNowParts } from '../lib/datetime'
import type { WibParts } from '../lib/datetime'

export function Spinner({ className = '' }: { className?: string }) {
  return <Loader2 className={`animate-spin ${className}`} aria-hidden />
}

export function LoadingState({ label = 'Memuat data…' }: { label?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-16" role="status" aria-live="polite">
      <Spinner className="size-7 text-shell" />
      <p className="text-sm muted">{label}</p>
    </div>
  )
}

export function EmptyState({
  title,
  description,
  action,
  icon,
}: {
  title: string
  description?: string
  action?: ReactNode
  icon?: ReactNode
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 px-6 py-14 text-center">
      <div className="grid size-14 place-items-center rounded-2xl bg-[var(--app-surface-2)] text-shell">
        {icon ?? <Inbox className="size-6" aria-hidden />}
      </div>
      <div>
        <p className="font-bold">{title}</p>
        {description && <p className="mt-1 max-w-sm text-sm muted">{description}</p>}
      </div>
      {action}
    </div>
  )
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 px-6 py-14 text-center" role="alert">
      <div className="grid size-14 place-items-center rounded-2xl bg-loss/15 text-plum dark:text-loss">
        <AlertTriangle className="size-6" aria-hidden />
      </div>
      <div>
        <p className="font-bold">Terjadi kesalahan</p>
        <p className="mt-1 max-w-sm text-sm muted">{message}</p>
      </div>
      {onRetry && (
        <button type="button" className="btn-ghost" onClick={onRetry}>
          Coba lagi
        </button>
      )}
    </div>
  )
}

const TONE = {
  win: 'bg-lime text-plum',
  loss: 'bg-loss/90 text-plum',
  be: 'bg-be text-plum',
  shell: 'bg-shell/15 text-shell dark:text-shell-soft',
  danger: 'bg-loss/20 text-plum dark:text-loss',
} as const

export function Chip({ tone, children }: { tone: keyof typeof TONE; children: ReactNode }) {
  return <span className={`chip ${TONE[tone]}`}>{children}</span>
}

// Selalu sertakan label teks untuk WIN/LOSS/BE, bukan hanya warna.
export function OutcomeBadge({ outcome }: { outcome: 'WIN' | 'LOSS' | 'BE' }) {
  return <Chip tone={outcome === 'WIN' ? 'win' : outcome === 'LOSS' ? 'loss' : 'be'}>{outcome}</Chip>
}

export function Field({
  label,
  hint,
  children,
  htmlFor,
}: {
  label: string
  hint?: string
  children: ReactNode
  htmlFor?: string
}) {
  return (
    <div>
      <label className="app-label" htmlFor={htmlFor}>
        {label}
      </label>
      {children}
      {hint && <p className="mt-1 text-[11px] faint">{hint}</p>}
    </div>
  )
}

export function Modal({
  open,
  onClose,
  title,
  children,
  wide = false,
}: {
  open: boolean
  onClose: () => void
  title: string
  children: ReactNode
  wide?: boolean
}) {
  if (!open) return null
  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-plum/40 p-4 backdrop-blur-sm"
      onClick={onClose}
      role="presentation"
    >
      <div
        className={`card reveal my-8 w-full ${wide ? 'max-w-3xl' : 'max-w-md'} p-6`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-5 flex items-center justify-between gap-4">
          <h2 className="text-lg font-extrabold">{title}</h2>
          <button type="button" className="btn-ghost !px-2.5 !py-1.5 text-xs" onClick={onClose} aria-label="Tutup">
            Tutup
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Hapus',
  busy = false,
  onConfirm,
  onCancel,
}: {
  open: boolean
  title: string
  message: string
  confirmLabel?: string
  busy?: boolean
  onConfirm: () => void
  onCancel: () => void
}) {
  return (
    <Modal open={open} onClose={onCancel} title={title}>
      <p className="text-sm muted">{message}</p>
      <div className="mt-6 flex justify-end gap-2">
        <button type="button" className="btn-ghost" onClick={onCancel} disabled={busy}>
          Batal
        </button>
        <button
          type="button"
          className="inline-flex items-center gap-2 rounded-xl bg-loss px-4 py-2.5 text-sm font-bold text-plum transition hover:brightness-95 disabled:opacity-50"
          onClick={onConfirm}
          disabled={busy}
        >
          {busy && <Spinner className="size-4" />}
          {confirmLabel}
        </button>
      </div>
    </Modal>
  )
}

export function PageHeader({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight md:text-[28px]">{title}</h1>
        {subtitle && <p className="mt-1 text-sm muted">{subtitle}</p>}
      </div>
      {action}
    </div>
  )
}

export function StatCard({
  label,
  value,
  sub,
  tone = 'default',
  icon,
  progress,
}: {
  label: string
  value: ReactNode
  sub?: ReactNode
  tone?: 'default' | 'win' | 'loss'
  icon?: ReactNode
  /** 0-100: bar tipis di bawah nilai (mis. win rate). */
  progress?: number
}) {
  const pct = progress == null ? null : Math.min(100, Math.max(0, progress))
  return (
    <div
      className={`card reveal p-5 ${
        tone === 'win' ? 'border-lime/50' : tone === 'loss' ? 'border-loss/45' : ''
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-wide faint">{label}</p>
        {icon && <span className="text-shell">{icon}</span>}
      </div>
      <p
        className={`dark-num mt-2 text-2xl font-extrabold ${
          tone === 'win' ? 'text-[#5f7a12] dark:text-lime' : tone === 'loss' ? 'text-[#c2483d] dark:text-loss' : ''
        }`}
      >
        {value}
      </p>
      {pct != null && (
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-[var(--app-surface-2)]">
          <div
            className={`h-full rounded-full transition-[width] duration-500 ${
              pct >= 50 ? 'bg-lime-deep' : 'bg-loss'
            }`}
            style={{ width: `${pct}%` }}
          />
        </div>
      )}
      {sub && <div className={`${pct != null ? 'mt-2' : 'mt-1'} text-xs muted`}>{sub}</div>}
    </div>
  )
}

// ---------- Dropdown kustom (pengganti <select> bawaan biar senada tema) ----------

export interface SelectOption {
  value: string
  label: string
  disabled?: boolean
}

export interface SelectGroup {
  label: string
  options: SelectOption[]
}

export function Select({
  id,
  value,
  groups,
  onChange,
  disabled = false,
  compact = false,
  ariaLabel,
  className = '',
}: {
  id?: string
  value: string
  groups: SelectGroup[]
  onChange: (value: string) => void
  disabled?: boolean
  compact?: boolean
  ariaLabel?: string
  className?: string
}) {
  const [open, setOpen] = useState(false)
  const boxRef = useRef<HTMLDivElement>(null)
  const selected = groups.flatMap((g) => g.options).find((o) => o.value === value)

  useEffect(() => {
    if (!open) return
    function onDown(e: MouseEvent) {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false)
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div ref={boxRef} className={`relative ${className}`}>
      <button
        id={id}
        type="button"
        onClick={() => !disabled && setOpen((v) => !v)}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        className={`flex w-full items-center justify-between gap-2 rounded-xl border bg-[var(--app-surface)] text-left font-semibold transition disabled:cursor-not-allowed disabled:opacity-60 ${
          compact ? 'px-3 py-1.5 text-xs' : 'px-3.5 py-2.5 text-sm'
        } ${
          open
            ? 'border-shell shadow-[0_0_0_3px_rgb(111_107_168/0.18)]'
            : 'border-[var(--app-border)] hover:border-shell/50'
        }`}
      >
        <span className="truncate">{selected?.label ?? 'Pilih…'}</span>
        <ChevronDown
          className={`size-4 shrink-0 text-shell transition-transform duration-150 ${open ? 'rotate-180' : ''}`}
          aria-hidden
        />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label={ariaLabel}
          className="no-scrollbar reveal absolute left-0 z-40 mt-2 max-h-72 w-max min-w-full max-w-72 overflow-y-auto rounded-2xl border border-[var(--app-border)] bg-[var(--app-surface)] p-1.5 shadow-[0_18px_40px_-12px_rgb(61_43_82/0.35)]"
        >
          {groups.map((g) => (
            <div key={g.label || 'group'} className="mb-1 last:mb-0">
              {g.label && (
                <p className="px-2.5 pb-1 pt-2 text-[10px] font-bold uppercase tracking-widest faint">{g.label}</p>
              )}
              {g.options.map((o) => {
                const on = o.value === value
                return (
                  <button
                    key={o.value}
                    type="button"
                    role="option"
                    aria-selected={on}
                    disabled={o.disabled}
                    onClick={() => {
                      onChange(o.value)
                      setOpen(false)
                    }}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-sm transition disabled:cursor-not-allowed disabled:opacity-40 ${
                      on
                        ? 'bg-plum font-bold text-white dark:bg-lime dark:text-plum'
                        : 'font-semibold hover:bg-[var(--app-surface-2)]'
                    }`}
                  >
                    <span className="truncate">{o.label}</span>
                    {on && <Check className="size-4 shrink-0" aria-hidden />}
                  </button>
                )
              })}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

// ---------- Pemilih tanggal / waktu kustom (pengganti popup bawaan browser) ----------
// Nilai yang dipegang komponen adalah string jam WIB ('YYYY-MM-DD' / 'YYYY-MM-DDTHH:mm'),
// jadi input tetap konsisten WIB walau zona waktu perangkat bukan WIB.

const MONTH_NAMES = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember']
const DAY_SHORT = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min']
const pad2 = (n: number) => String(n).padStart(2, '0')

function parseInputDate(v: string): WibParts | null {
  if (!v.trim()) return null
  const wib = parseWibInput(v)
  if (wib) return wib
  const d = new Date(v)
  if (Number.isNaN(d.getTime())) return null
  return { year: d.getFullYear(), month: d.getMonth(), day: d.getDate(), hours: d.getHours(), minutes: d.getMinutes() }
}

export function DateTimePicker({
  id,
  value,
  onChange,
  withTime = true,
  ariaLabel,
  placeholder = 'Pilih tanggal',
  className = '',
}: {
  id?: string
  value: string
  onChange: (value: string) => void
  withTime?: boolean
  ariaLabel?: string
  placeholder?: string
  className?: string
}) {
  const [open, setOpen] = useState(false)
  const boxRef = useRef<HTMLDivElement>(null)
  const parsed = parseInputDate(value)
  const nowWib = wibNowParts()
  const [view, setView] = useState(() => {
    const base = parsed ?? nowWib
    return { year: base.year, month: base.month }
  })

  useEffect(() => {
    if (!open) return
    function onDown(e: MouseEvent) {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false)
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  function toggle() {
    if (!open) {
      const base = parsed ?? wibNowParts()
      setView({ year: base.year, month: base.month })
    }
    setOpen((v) => !v)
  }

  function shiftMonth(delta: 1 | -1) {
    setView((c) => {
      const m = c.month + delta
      if (m < 0) return { year: c.year - 1, month: 11 }
      if (m > 11) return { year: c.year + 1, month: 0 }
      return { year: c.year, month: m }
    })
  }

  function pickDay(day: number) {
    const base = parsed ?? wibNowParts()
    onChange(
      formatWibInput(
        {
          year: view.year,
          month: view.month,
          day,
          hours: withTime ? base.hours : 0,
          minutes: withTime ? base.minutes : 0,
        },
        withTime,
      ),
    )
    if (!withTime) setOpen(false)
  }

  function setTime(h: number, m: number) {
    const base = parsed ?? wibNowParts()
    onChange(formatWibInput({ ...base, hours: h, minutes: m }, withTime))
  }

  const selKey = parsed ? `${parsed.year}-${parsed.month}-${parsed.day}` : null
  const todayKey = `${nowWib.year}-${nowWib.month}-${nowWib.day}`

  const first = new Date(view.year, view.month, 1)
  const offset = (first.getDay() + 6) % 7
  const days = new Date(view.year, view.month + 1, 0).getDate()
  const cells: (number | null)[] = [
    ...Array.from({ length: offset }, () => null),
    ...Array.from({ length: days }, (_, i) => i + 1),
  ]
  const hours = parsed ? parsed.hours : 0
  const minutes = parsed ? parsed.minutes : 0

  return (
    <div ref={boxRef} className={`relative ${className}`}>
      <button
        id={id}
        type="button"
        onClick={toggle}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={ariaLabel}
        className={`flex w-full items-center justify-between gap-3 rounded-xl border bg-[var(--app-surface)] py-2.5 pl-3.5 pr-3 text-left text-sm font-semibold transition ${
          open
            ? 'border-shell shadow-[0_0_0_3px_rgb(111_107_168/0.18)]'
            : 'border-[var(--app-border)] hover:border-shell/50'
        }`}
      >
        <span className={`truncate ${parsed ? '' : 'faint'}`}>
          {parsed
            ? `${pad2(parsed.day)}/${pad2(parsed.month + 1)}/${parsed.year}${
                withTime ? ` ${pad2(hours)}:${pad2(minutes)}` : ''
              }`
            : placeholder}
        </span>
        <CalendarDays className="size-4 shrink-0 text-shell" aria-hidden />
      </button>

      {open && (
        <div className="reveal absolute left-0 z-50 mt-2 w-[236px] rounded-2xl border border-[var(--app-border)] bg-[var(--app-surface)] p-2.5 shadow-[0_18px_40px_-12px_rgb(61_43_82/0.35)]">
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              aria-label="Bulan sebelumnya"
              className="grid size-6 place-items-center rounded-lg text-[var(--app-text-2)] transition hover:bg-[var(--app-surface-2)] hover:text-[var(--app-text)]"
            >
              <ChevronLeft className="size-3.5" aria-hidden />
            </button>
            <p className="text-xs font-extrabold">
              {MONTH_NAMES[view.month]} {view.year}
            </p>
            <button
              type="button"
              onClick={() => shiftMonth(1)}
              aria-label="Bulan berikutnya"
              className="grid size-6 place-items-center rounded-lg text-[var(--app-text-2)] transition hover:bg-[var(--app-surface-2)] hover:text-[var(--app-text)]"
            >
              <ChevronRight className="size-3.5" aria-hidden />
            </button>
          </div>

          <div className="grid grid-cols-7 gap-0.5 text-center text-[9px] font-bold uppercase tracking-wide faint">
            {DAY_SHORT.map((d) => (
              <span key={d} className="py-0.5">
                {d[0]}
              </span>
            ))}
          </div>
          <div className="mt-0.5 grid grid-cols-7 gap-0.5">
            {cells.map((day, i) => {
              if (day == null) return <span key={`e${i}`} aria-hidden />
              const key = `${view.year}-${view.month}-${day}`
              const isSel = selKey === key
              const isToday = todayKey === key
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => pickDay(day)}
                  aria-pressed={isSel}
                  aria-label={`Pilih tanggal ${day}`}
                  className={`grid h-8 w-full place-items-center rounded-lg text-[11px] font-bold transition ${
                    isSel
                      ? 'bg-plum text-white shadow-sm dark:bg-lime dark:text-plum'
                      : 'text-[var(--app-text-2)] hover:bg-[var(--app-surface-2)] hover:text-[var(--app-text)]'
                  } ${isToday && !isSel ? 'ring-1 ring-shell/60' : ''}`}
                >
                  {day}
                </button>
              )
            })}
          </div>

          {withTime && (
            <div className="mt-3 flex items-end gap-2 border-t border-[var(--app-border)] pt-3">
              <label className="flex-1">
                <span className="mb-1 block text-[10px] font-bold uppercase tracking-wide faint">Jam</span>
                <input
                  type="number"
                  min={0}
                  max={23}
                  className="app-input !py-1.5 text-center text-sm"
                  value={hours}
                  onChange={(e) => setTime(Math.min(23, Math.max(0, Number(e.target.value) || 0)), minutes)}
                />
              </label>
              <label className="flex-1">
                <span className="mb-1 block text-[10px] font-bold uppercase tracking-wide faint">Menit</span>
                <input
                  type="number"
                  min={0}
                  max={59}
                  className="app-input !py-1.5 text-center text-sm"
                  value={minutes}
                  onChange={(e) => setTime(hours, Math.min(59, Math.max(0, Number(e.target.value) || 0)))}
                />
              </label>
            </div>
          )}

          <div className="mt-3 flex items-center justify-between gap-2 border-t border-[var(--app-border)] pt-3">
            <button
              type="button"
              onClick={() => {
                onChange(formatWibInput(wibNowParts(), withTime))
                setOpen(false)
              }}
              className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-bold text-shell transition hover:bg-shell/10 dark:text-shell-soft"
            >
              <CalendarDays className="size-3.5" aria-hidden /> Sekarang
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-lg bg-plum px-3 py-1.5 text-xs font-bold text-white transition hover:brightness-110 dark:bg-lime dark:text-plum"
            >
              Selesai
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
