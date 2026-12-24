import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { BookOpen, CalendarDays, ChevronLeft, ChevronRight, Pencil, X } from 'lucide-react'
import { listAccounts, listTradesWithTags } from '../lib/api'
import { currencyOf, displayCurrency, fmtMoney, formatWib, fromUsd, outcomeOf, sessionOfWib, wibDateKey } from '../lib/calc'
import { useAsync } from '../lib/useAsync'
import type { Session } from '../lib/calc'
import type { TradeWithTags } from '../lib/types'
import { EmptyState, ErrorState, LoadingState, OutcomeBadge, PageHeader } from '../components/ui'

const MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember']
const DOW = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min']
const SESSIONS: Session[] = ['Asia', 'London', 'New York']

// Menit awal sesi dalam WIB → dipakai untuk menampilkan jam rentang.
const SESSION_META: Record<Session, { wib: string; desc: string }> = {
  Asia: { wib: '07.00 - 14.59', desc: 'Tokyo / Sydney' },
  London: { wib: '15.00 - 21.59', desc: 'London' },
  'New York': { wib: '22.00 - 06.59', desc: 'New York' },
}

// Kunci tanggal (YYYY-MM-DD) untuk Date kalender UTC.
function dayKey(d: Date): string {
  return d.toISOString().slice(0, 10)
}

// Angka ringkas di sel kalender: 1.250 -> "1,3k", -45 -> "−45"
function compactNum(n: number): string {
  const abs = Math.abs(n)
  const body =
    abs >= 1000
      ? `${(abs / 1000).toLocaleString('id-ID', { maximumFractionDigits: 1 })}k`
      : abs.toLocaleString('id-ID', { maximumFractionDigits: abs >= 100 ? 0 : 1 })
  const sign = n < 0 ? '−' : n > 0 ? '+' : ''
  return `${sign}${body}`
}

export function JournalPage() {
  const navigate = useNavigate()
  const trades = useAsync(() => listTradesWithTags(), [])
  const accounts = useAsync(() => listAccounts(), [])
  const [cursor, setCursor] = useState(() => {
    const w = new Date(Date.now() + 7 * 3600 * 1000) // bulan WIB berjalan
    return { year: w.getUTCFullYear(), month: w.getUTCMonth() }
  })
  const [weekOffset, setWeekOffset] = useState(0)
  const [selectedDay, setSelectedDay] = useState<string | null>(null)
  const cur = displayCurrency(accounts.data ?? [])

  // Pindah bulan / minggu: filter tanggal dilepas biar trade tetap kelihatan.
  function goMonth(delta: 1 | -1) {
    setSelectedDay(null)
    setWeekOffset(0)
    setCursor((c) => {
      const m = c.month + delta
      if (m < 0) return { year: c.year - 1, month: 11 }
      if (m > 11) return { year: c.year + 1, month: 0 }
      return { year: c.year, month: m }
    })
  }

  function goWeek(delta: 1 | -1) {
    setSelectedDay(null)
    setWeekOffset((w) => Math.min(weeks.length - 1, Math.max(0, w + delta)))
  }

  function selectDay(key: string) {
    if (selectedDay === key) return setSelectedDay(null)
    setSelectedDay(key)
    const wi = weeks.findIndex((w) => key >= dayKey(w.start) && key <= dayKey(w.end))
    if (wi >= 0) setWeekOffset(wi)
  }

  const byDay = useMemo(() => {
    const map = new Map<string, { net: number; count: number }>()
    for (const t of trades.data ?? []) {
      const key = wibDateKey(t.closed_at ?? t.opened_at)
      const cur = map.get(key) ?? { net: 0, count: 0 }
      cur.net += t.net_profit
      cur.count++
      map.set(key, cur)
    }
    return map
  }, [trades.data])

  const thisMonth = (() => {
    const w = new Date(Date.now() + 7 * 3600 * 1000)
    return { year: w.getUTCFullYear(), month: w.getUTCMonth() }
  })()
  const todayKey = dayKey(new Date(Date.now() + 7 * 3600 * 1000))
  const isThisMonth = cursor.year === thisMonth.year && cursor.month === thisMonth.month
  const monthPrefix = `${cursor.year}-${String(cursor.month + 1).padStart(2, '0')}`
  const monthSummary = (() => {
    let days = 0
    let wins = 0
    let losses = 0
    let net = 0
    for (const [k, v] of byDay) {
      if (!k.startsWith(monthPrefix)) continue
      days++
      net += v.net
      if (v.net > 0) wins++
      else if (v.net < 0) losses++
    }
    return { days, wins, losses, net }
  })()

  function goToday() {
    setSelectedDay(null)
    setWeekOffset(0)
    setCursor(thisMonth)
  }

  // Senin pertama tiap minggu di bulan yang dipilih.
  const weeks = useMemo(() => {
    const first = new Date(Date.UTC(cursor.year, cursor.month, 1))
    const last = new Date(Date.UTC(cursor.year, cursor.month + 1, 0))
    const out: { start: Date; end: Date }[] = []
    const start = new Date(first)
    const dow = (start.getUTCDay() + 6) % 7 // Senin=0
    start.setUTCDate(start.getUTCDate() - dow)
    const cur = new Date(start)
    while (cur <= last) {
      const s = new Date(cur)
      const e = new Date(cur)
      e.setUTCDate(e.getUTCDate() + 6)
      out.push({ start: s, end: e })
      cur.setUTCDate(cur.getUTCDate() + 7)
    }
    return out
  }, [cursor])

  const week = weeks[Math.min(weekOffset, weeks.length - 1)] ?? weeks[0]

  const weekTrades = useMemo(() => {
    if (!week) return []
    const s = dayKey(week.start)
    const e = dayKey(week.end)
    return (trades.data ?? []).filter((t) => {
      const k = wibDateKey(t.closed_at ?? t.opened_at)
      return k >= s && k <= e && (!selectedDay || k === selectedDay)
    })
  }, [trades.data, week, selectedDay])

  const weekSummary = weekTrades.reduce(
    (acc, t) => {
      acc.net += t.net_profit
      if (t.net_profit > 0) acc.wins++
      else if (t.net_profit < 0) acc.losses++
      else acc.be++
      return acc
    },
    { net: 0, wins: 0, losses: 0, be: 0 },
  )

  const accountName = (id: string) => (accounts.data ?? []).find((a) => a.id === id)?.name ?? ''

  if (trades.loading) return <LoadingState />
  if (trades.error) return <ErrorState message={trades.error} onRetry={() => void trades.reload()} />

  if ((trades.data ?? []).length === 0) {
    return (
      <>
        <PageHeader title="Jurnal" subtitle="Kalender performa dan grid mingguan per sesi." />
        <div className="card">
          <EmptyState
            title="Jurnal masih kosong"
            description="Setiap trade yang dicatat akan muncul di kalender dan grid mingguan."
            icon={<BookOpen className="size-6" aria-hidden />}
            action={
              <Link to="/trade/baru" className="btn-primary">
                Catat Trade
              </Link>
            }
          />
        </div>
      </>
    )
  }

  return (
    <>
      <PageHeader title="Jurnal" subtitle="Warna hari = hasil harian. Grid mingguan dibagi sesi Asia / London / New York (WIB)." />

      <div className="grid gap-5 xl:grid-cols-[380px_1fr]">
        {/* Kalender bulanan */}
        <section className="card h-fit p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-widest faint">Kalender trading</p>
              <h2 className="mt-0.5 text-xl font-extrabold">
                {MONTHS[cursor.month]} {cursor.year}
              </h2>
            </div>
            <div className="flex items-center gap-1.5">
              {!isThisMonth && (
                <button type="button" className="btn-ghost !px-2.5 !py-1.5 text-[11px]" onClick={goToday}>
                  <CalendarDays className="size-3.5" aria-hidden /> Hari ini
                </button>
              )}
              <div className="flex items-center gap-0.5 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface-2)] p-0.5">
                <button
                  type="button"
                  className="grid size-7 place-items-center rounded-lg transition hover:bg-[var(--app-surface)] hover:text-[var(--app-text)]"
                  aria-label="Bulan sebelumnya"
                  onClick={() => goMonth(-1)}
                >
                  <ChevronLeft className="size-4" aria-hidden />
                </button>
                <button
                  type="button"
                  className="grid size-7 place-items-center rounded-lg transition hover:bg-[var(--app-surface)] hover:text-[var(--app-text)]"
                  aria-label="Bulan berikutnya"
                  onClick={() => goMonth(1)}
                >
                  <ChevronRight className="size-4" aria-hidden />
                </button>
              </div>
            </div>
          </div>

          <div className="mt-3 grid grid-cols-3 gap-2">
            <div className="rounded-xl bg-[var(--app-surface-2)] px-3 py-2">
              <p className="text-[10px] font-bold uppercase tracking-wide faint">Net bulan</p>
              <p
                className={`dark-num truncate text-sm font-extrabold ${
                  monthSummary.net > 0
                    ? 'text-[#5f7a12] dark:text-lime'
                    : monthSummary.net < 0
                      ? 'text-[#c2483d] dark:text-loss'
                      : ''
                }`}
              >
                {fmtMoney(monthSummary.net, cur, true)}
              </p>
            </div>
            <div className="rounded-xl bg-[var(--app-surface-2)] px-3 py-2">
              <p className="text-[10px] font-bold uppercase tracking-wide faint">Hari aktif</p>
              <p className="dark-num text-sm font-extrabold">{monthSummary.days}</p>
            </div>
            <div className="rounded-xl bg-[var(--app-surface-2)] px-3 py-2">
              <p className="text-[10px] font-bold uppercase tracking-wide faint">Win / Loss</p>
              <p className="dark-num text-sm font-extrabold">
                <span className="text-[#5f7a12] dark:text-lime">{monthSummary.wins}</span>
                <span className="faint"> / </span>
                <span className="text-[#c2483d] dark:text-loss">{monthSummary.losses}</span>
              </p>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-7 gap-1 rounded-xl bg-[var(--app-surface-2)] py-1.5 text-center text-[10px] font-bold uppercase tracking-wide faint">
            {DOW.map((d, i) => (
              <span key={d} className={i >= 5 ? 'text-[#c2483d]/80 dark:text-loss/80' : ''}>
                {d}
              </span>
            ))}
          </div>
          <div className="mt-1.5 grid grid-cols-7 gap-1.5">
            {(() => {
              const first = new Date(Date.UTC(cursor.year, cursor.month, 1))
              const offset = (first.getUTCDay() + 6) % 7
              const days = new Date(Date.UTC(cursor.year, cursor.month + 1, 0)).getUTCDate()
              const cells = []
              for (let i = 0; i < offset; i++) cells.push(<span key={`e${i}`} aria-hidden />)
              for (let d = 1; d <= days; d++) {
                const key = `${cursor.year}-${String(cursor.month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`
                const v = byDay.get(key)
                const active = selectedDay === key
                const today = todayKey === key
                const weekend = (new Date(Date.UTC(cursor.year, cursor.month, d)).getUTCDay() + 6) % 7 >= 5
                const cellClass = active
                  ? 'border-transparent bg-gradient-to-br from-plum to-[#5B4379] text-white shadow-lg shadow-plum/30 ring-2 ring-lime ring-offset-2 ring-offset-[var(--app-surface)] dark:from-lime dark:to-lime-deep dark:text-plum dark:shadow-lime/20 dark:ring-plum/50'
                  : v
                    ? v.net > 0
                      ? 'border-lime/50 bg-lime/15 text-[var(--app-text)] hover:-translate-y-0.5 hover:border-lime hover:shadow-md hover:shadow-lime/20'
                      : v.net < 0
                        ? 'border-loss/45 bg-loss/10 text-[var(--app-text)] hover:-translate-y-0.5 hover:border-loss hover:shadow-md hover:shadow-loss/20'
                        : 'border-be/70 bg-be/20 text-[var(--app-text)] hover:-translate-y-0.5 hover:border-be'
                    : `border-transparent ${weekend ? 'text-[var(--app-text-3)]/70' : 'text-[var(--app-text-2)]'} hover:border-[var(--app-border)] hover:bg-[var(--app-surface-2)] hover:text-[var(--app-text)]`
                cells.push(
                  <button
                    key={key}
                    type="button"
                    onClick={() => selectDay(key)}
                    aria-pressed={active}
                    aria-label={`Pilih tanggal ${key}`}
                    title={v ? `${key}: ${fmtMoney(v.net, cur, true)} (${v.count} trade)` : key}
                    className={`group relative flex aspect-square flex-col items-center justify-center gap-0.5 rounded-xl border text-[11px] font-bold transition duration-150 ${cellClass} ${
                      today && !active ? 'border-shell/60 bg-shell/10' : ''
                    }`}
                  >
                    <span
                      className={`leading-none ${
                        today && !active ? 'grid size-5 place-items-center rounded-full bg-shell text-[10px] font-black text-white' : ''
                      }`}
                    >
                      {d}
                    </span>
                    {v && (
                      <span
                        className={`text-[8px] font-extrabold leading-none ${
                          active
                            ? 'text-lime dark:text-plum'
                            : v.net > 0
                              ? 'text-[#5f7a12] dark:text-lime'
                              : v.net < 0
                                ? 'text-[#c2483d] dark:text-loss'
                                : 'faint'
                        }`}
                      >
                        {compactNum(fromUsd(v.net, cur))}
                      </span>
                    )}
                    {v && v.count > 1 && (
                      <span
                        className={`absolute -right-1 -top-1 grid size-3.5 place-items-center rounded-full text-[7px] font-black ${
                          active ? 'bg-lime text-plum dark:bg-plum dark:text-lime' : 'bg-plum text-white dark:bg-lime dark:text-plum'
                        }`}
                      >
                        {v.count}
                      </span>
                    )}
                  </button>,
                )
              }
              return cells
            })()}
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-[var(--app-border)] pt-3 text-[11px] muted">
            <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-full bg-lime" /> Profit</span>
            <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-full bg-loss" /> Loss</span>
            <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-full bg-be" /> BE</span>
            <span className="ml-auto faint">Klik tanggal untuk filter minggu</span>
          </div>
        </section>

        {/* Grid mingguan */}
        <section className="card p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-extrabold">
                Minggu {week ? `${week.start.getUTCDate()}/${week.start.getUTCMonth() + 1}` : ''} - {week ? `${week.end.getUTCDate()}/${week.end.getUTCMonth() + 1}` : ''}
              </h2>
              <p className="text-xs muted">
                Net <span className={`dark-num font-bold ${weekSummary.net >= 0 ? 'text-[#5f7a12] dark:text-lime' : 'text-[#c2483d] dark:text-loss'}`}>{fmtMoney(weekSummary.net, cur, true)}</span>{' '}
                · {weekSummary.wins}W {weekSummary.losses}L {weekSummary.be}BE
              </p>
              {selectedDay && (
                <button
                  type="button"
                  onClick={() => setSelectedDay(null)}
                  className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-shell/15 px-2.5 py-1 text-[11px] font-bold text-shell dark:text-shell-soft"
                >
                  Tanggal {selectedDay}
                  <X className="size-3" aria-hidden />
                </button>
              )}
            </div>
            <div className="flex gap-1">
              <button type="button" className="btn-ghost !p-1.5" aria-label="Minggu sebelumnya" onClick={() => goWeek(-1)} disabled={weekOffset === 0}>
                <ChevronLeft className="size-4" aria-hidden />
              </button>
              <button type="button" className="btn-ghost !p-1.5" aria-label="Minggu berikutnya" onClick={() => goWeek(1)} disabled={weekOffset >= weeks.length - 1}>
                <ChevronRight className="size-4" aria-hidden />
              </button>
            </div>
          </div>

          <div className="space-y-4">
            {SESSIONS.map((s) => {
              const list = weekTrades.filter((t) => sessionOfWib(t.closed_at ?? t.opened_at) === s)
              const net = list.reduce((a, t) => a + t.net_profit, 0)
              return (
                <div key={s}>
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <p className="text-xs font-extrabold uppercase tracking-wide">
                      {s} <span className="font-semibold normal-case faint">· {SESSION_META[s].wib} WIB</span>
                    </p>
                    <span className={`dark-num text-xs font-bold ${list.length === 0 ? 'faint' : net >= 0 ? 'text-[#5f7a12] dark:text-lime' : 'text-[#c2483d] dark:text-loss'}`}>
                      {list.length === 0 ? 'tidak ada trade' : `${fmtMoney(net, cur, true)} · ${list.length} trade`}
                    </span>
                  </div>
                  {list.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-[var(--app-border)] px-3 py-4 text-center text-xs faint">
                      Kosong di sesi ini
                    </div>
                  ) : (
                    <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
                      {list.map((t) => (
                        <TradeMiniCard key={t.id} trade={t} account={accountName(t.account_id)} currency={currencyOf(accounts.data ?? [], t.account_id)} onOpen={() => navigate(`/trade/${t.id}`)} />
                      ))}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </section>
      </div>
    </>
  )
}

function TradeMiniCard({
  trade,
  account,
  currency,
  onOpen,
}: {
  trade: TradeWithTags
  account: string
  currency: string
  onOpen: () => void
}) {
  const o = outcomeOf(trade.net_profit)
  return (
    <button
      type="button"
      onClick={onOpen}
      className={`group w-44 shrink-0 rounded-2xl border p-3 text-left transition hover:-translate-y-0.5 hover:shadow-md ${
        o === 'WIN' ? 'border-lime/70 bg-lime/15' : o === 'LOSS' ? 'border-loss/60 bg-loss/10' : 'border-[#D9D8E3] bg-be/20'
      }`}
      aria-label={`Buka ${trade.pair} ${trade.direction}`}
    >
      <div className="flex items-center justify-between gap-1">
        <span className="text-sm font-extrabold">{trade.pair}</span>
        <OutcomeBadge outcome={o} />
      </div>
      <p className="mt-1 text-[11px] font-semibold muted">
        {trade.direction} · {trade.lot} lot {account && `· ${account}`}
      </p>
      <p className={`dark-num mt-1 text-sm font-extrabold ${o === 'WIN' ? 'text-[#5f7a12] dark:text-lime' : o === 'LOSS' ? 'text-[#c2483d] dark:text-loss' : ''}`}>
        {fmtMoney(trade.net_profit, currency, true)}
      </p>
      <p className="mt-1 flex items-center justify-between text-[10px] faint">
        {formatWib(trade.closed_at ?? trade.opened_at).slice(5)}
        <Pencil className="size-3 opacity-0 transition group-hover:opacity-100" aria-hidden />
      </p>
    </button>
  )
}
