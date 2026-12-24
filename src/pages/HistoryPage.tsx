import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowUpDown, History as HistoryIcon, Pencil, Search, Tag } from 'lucide-react'
import { listAccounts, listTags, listTradesWithTags } from '../lib/api'
import { currencyOf, displayCurrency, fmtMoney, formatWib, outcomeOf } from '../lib/calc'
import { useAsync } from '../lib/useAsync'
import type { TradeWithTags } from '../lib/types'
import { Chip, EmptyState, ErrorState, LoadingState, OutcomeBadge, PageHeader, Select } from '../components/ui'

type OutcomeFilter = 'ALL' | 'WIN' | 'LOSS' | 'BE'
type SortKey = 'closed_at' | 'net_profit' | 'pair'

export function HistoryPage() {
  const navigate = useNavigate()
  const trades = useAsync(() => listTradesWithTags(), [])
  const accounts = useAsync(() => listAccounts(), [])
  const tags = useAsync(() => listTags(), [])

  const [q, setQ] = useState('')
  const [outcome, setOutcome] = useState<OutcomeFilter>('ALL')
  const [tagFilter, setTagFilter] = useState<string>('all')
  const [accountFilter, setAccountFilter] = useState<string>('all')
  const [sort, setSort] = useState<SortKey>('closed_at')
  const [desc, setDesc] = useState(true)

  const loading = trades.loading || accounts.loading
  const error = trades.error || accounts.error

  const accountName = (id: string) => (accounts.data ?? []).find((a) => a.id === id)?.name ?? '—'

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase()
    const list = (trades.data ?? []).filter((t) => {
      if (needle && !`${t.pair} ${t.notes ?? ''} ${t.tags.map((x) => x.name).join(' ')}`.toLowerCase().includes(needle)) return false
      if (outcome !== 'ALL' && outcomeOf(t.net_profit) !== outcome) return false
      if (tagFilter !== 'all' && !t.tags.some((x) => x.name === tagFilter)) return false
      if (accountFilter !== 'all' && t.account_id !== accountFilter) return false
      return true
    })
    const sorted = [...list].sort((a, b) => {
      let r = 0
      if (sort === 'pair') r = a.pair.localeCompare(b.pair)
      else if (sort === 'net_profit') r = a.net_profit - b.net_profit
      else r = new Date(a.closed_at ?? a.opened_at).getTime() - new Date(b.closed_at ?? b.opened_at).getTime()
      return desc ? -r : r
    })
    return sorted
  }, [trades.data, q, outcome, tagFilter, accountFilter, sort, desc])

  const totalNet = rows.reduce((s, t) => s + t.net_profit, 0)
  const curOf = (accountId: string) => currencyOf(accounts.data ?? [], accountId)
  const cur = displayCurrency(
    (accounts.data ?? []).filter((a) => accountFilter === 'all' || a.id === accountFilter),
  )

  function toggleSort(key: SortKey) {
    if (sort === key) setDesc((d) => !d)
    else {
      setSort(key)
      setDesc(true)
    }
  }

  if (loading) return <LoadingState />
  if (error) return <ErrorState message={error} onRetry={() => void trades.reload()} />

  return (
    <>
      <PageHeader
        title="Riwayat Trade"
        subtitle={`${rows.length} trade · net ${fmtMoney(totalNet, cur, true)}`}
      />

      <div className="card mb-4 flex flex-wrap items-center gap-2 p-3">
        <div className="relative min-w-52 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 faint" aria-hidden />
          <input
            className="app-input !pl-9"
            placeholder="Cari pair, catatan, atau tag…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-label="Cari trade"
          />
        </div>
        <Select
          value={accountFilter}
          onChange={setAccountFilter}
          className="w-48 shrink-0"
          ariaLabel="Filter akun"
          groups={[
            {
              label: '',
              options: [
                { value: 'all', label: 'Semua akun' },
                ...(accounts.data ?? []).map((a) => ({ value: a.id, label: a.name })),
              ],
            },
          ]}
        />
        <div className="flex rounded-xl border border-[var(--app-border)] p-1" role="group" aria-label="Filter hasil">
          {(['ALL', 'WIN', 'LOSS', 'BE'] as OutcomeFilter[]).map((o) => (
            <button
              key={o}
              type="button"
              onClick={() => setOutcome(o)}
              aria-pressed={outcome === o}
              className={`rounded-lg px-2.5 py-1 text-xs font-bold transition ${
                outcome === o ? 'bg-plum text-white dark:bg-lime dark:text-plum' : 'muted'
              }`}
            >
              {o === 'ALL' ? 'Semua' : o}
            </button>
          ))}
        </div>
        <Select
          value={tagFilter}
          onChange={setTagFilter}
          className="w-44 shrink-0"
          ariaLabel="Filter tag"
          groups={[
            {
              label: '',
              options: [
                { value: 'all', label: 'Semua tag' },
                ...(tags.data ?? []).map((t) => ({ value: t.name, label: t.name })),
              ],
            },
          ]}
        />
      </div>

      {rows.length === 0 ? (
        <div className="card">
          <EmptyState
            title={(trades.data ?? []).length === 0 ? 'Belum ada trade' : 'Tidak ada trade yang cocok'}
            description={(trades.data ?? []).length === 0 ? 'Trade yang kamu catat akan tampil di sini.' : 'Coba ubah pencarian atau filter.'}
            icon={<HistoryIcon className="size-6" aria-hidden />}
            action={
              (trades.data ?? []).length === 0 ? (
                <Link to="/trade/baru" className="btn-primary">
                  Catat Trade Pertama
                </Link>
              ) : (
                <button
                  type="button"
                  className="btn-ghost"
                  onClick={() => {
                    setQ('')
                    setOutcome('ALL')
                    setTagFilter('all')
                    setAccountFilter('all')
                  }}
                >
                  Reset filter
                </button>
              )
            }
          />
        </div>
      ) : (
        <>
          {/* tabel desktop */}
          <div className="card hidden overflow-x-auto md:block">
            <table className="w-full min-w-[860px] text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--app-border)] text-[11px] uppercase tracking-wide faint">
                  <th className="px-4 py-3">
                    <button type="button" className="inline-flex items-center gap-1 font-bold" onClick={() => toggleSort('pair')}>
                      Pair <ArrowUpDown className="size-3" aria-hidden />
                    </button>
                  </th>
                  <th className="px-4 py-3">Arah</th>
                  <th className="px-4 py-3">Tutup (WIB)</th>
                  <th className="px-4 py-3 text-right">Lot</th>
                  <th className="px-4 py-3 text-right">
                    <button type="button" className="inline-flex items-center gap-1 font-bold" onClick={() => toggleSort('net_profit')}>
                      Net <ArrowUpDown className="size-3" aria-hidden />
                    </button>
                  </th>
                  <th className="px-4 py-3">Hasil</th>
                  <th className="px-4 py-3">Tag</th>
                  <th className="px-4 py-3">Akun</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody>
                {rows.map((t) => (
                  <tr key={t.id} className="border-b border-[var(--app-border)] last:border-0 hover:bg-[var(--app-surface-2)]">
                    <td className="px-4 py-3 font-bold">{t.pair}</td>
                    <td className="px-4 py-3">
                      <Chip tone={t.direction === 'BUY' ? 'win' : 'loss'}>{t.direction}</Chip>
                    </td>
                    <td className="px-4 py-3 text-xs muted">{t.closed_at ? formatWib(t.closed_at) : 'Terbuka'}</td>
                    <td className="dark-num px-4 py-3 text-right">{t.lot.toFixed(2)}</td>
                    <td className={`dark-num px-4 py-3 text-right font-extrabold ${t.net_profit > 0 ? 'text-[#5f7a12] dark:text-lime' : t.net_profit < 0 ? 'text-[#c2483d] dark:text-loss' : ''}`}>
                      {fmtMoney(t.net_profit, curOf(t.account_id), true)}
                    </td>
                    <td className="px-4 py-3">
                      <OutcomeBadge outcome={outcomeOf(t.net_profit)} />
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex max-w-48 flex-wrap gap-1">
                        {t.tags.map((x) => (
                          <span key={x.id} className="chip bg-loss/20 text-plum dark:text-loss">
                            <Tag className="size-2.5" aria-hidden /> {x.name}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs muted">{accountName(t.account_id)}</td>
                    <td className="px-4 py-3 text-right">
                      <button type="button" className="faint hover:text-[var(--app-text)]" aria-label="Ubah trade" onClick={() => navigate(`/trade/${t.id}`)}>
                        <Pencil className="size-4" aria-hidden />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* kartu mobile */}
          <ul className="space-y-3 md:hidden">
            {rows.map((t) => (
              <MobileTradeCard key={t.id} trade={t} account={accountName(t.account_id)} currency={curOf(t.account_id)} onEdit={() => navigate(`/trade/${t.id}`)} />
            ))}
          </ul>
        </>
      )}
    </>
  )
}

function MobileTradeCard({
  trade,
  account,
  currency,
  onEdit,
}: {
  trade: TradeWithTags
  account: string
  currency: string
  onEdit: () => void
}) {
  return (
    <li className="card p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="font-extrabold">
            {trade.pair}{' '}
            <span className="text-xs font-semibold faint">
              {trade.direction} · {trade.lot} lot · {account}
            </span>
          </p>
          <p className="text-[11px] faint">{trade.closed_at ? formatWib(trade.closed_at) : 'Terbuka'}</p>
        </div>
        <div className="flex items-center gap-2">
          <span className={`dark-num text-sm font-extrabold ${trade.net_profit > 0 ? 'text-[#5f7a12] dark:text-lime' : trade.net_profit < 0 ? 'text-[#c2483d] dark:text-loss' : ''}`}>
            {fmtMoney(trade.net_profit, currency, true)}
          </span>
          <OutcomeBadge outcome={outcomeOf(trade.net_profit)} />
        </div>
      </div>
      {trade.tags.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1">
          {trade.tags.map((x) => (
            <span key={x.id} className="chip bg-loss/20 text-plum dark:text-loss">
              {x.name}
            </span>
          ))}
        </div>
      )}
      <div className="mt-3 flex justify-end">
        <button type="button" className="btn-ghost !py-1.5 text-xs" onClick={onEdit}>
          <Pencil className="size-3.5" aria-hidden /> Ubah
        </button>
      </div>
    </li>
  )
}
