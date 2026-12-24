import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { Activity, ArrowDownLeft, ArrowUpRight, Target, TrendingDown, TrendingUp, Wallet } from 'lucide-react'
import { listAccounts, listTransactions, listTradesWithTags } from '../lib/api'
import { accountSummary } from '../lib/accounting'
import { currencyOf, dashboardStats, displayCurrency, equityCurve, fmtMoney, formatWib, profitFactor } from '../lib/calc'
import { useAsync } from '../lib/useAsync'
import { Chip, EmptyState, ErrorState, LoadingState, PageHeader, OutcomeBadge, Select, StatCard } from '../components/ui'

type Range = 'Harian' | 'Mingguan' | 'Bulanan' | 'Semua'

const RANGES: { key: Range; days: number | null }[] = [
  { key: 'Harian', days: 1 },
  { key: 'Mingguan', days: 7 },
  { key: 'Bulanan', days: 30 },
  { key: 'Semua', days: null },
]

export function DashboardPage() {
  const accounts = useAsync(() => listAccounts(), [])
  const trades = useAsync(() => listTradesWithTags(), [])
  const txs = useAsync(() => listTransactions(), [])
  const [range, setRange] = useState<Range>('Bulanan')
  const [accountFilter, setAccountFilter] = useState<string>('all')

  const loading = accounts.loading || trades.loading || txs.loading
  const error = accounts.error || trades.error || txs.error

  const filtered = useMemo(() => {
    const days = RANGES.find((r) => r.key === range)!.days
    const cutoff = days ? Date.now() - days * 86400000 : 0
    return (trades.data ?? []).filter(
      (t) =>
        (accountFilter === 'all' || t.account_id === accountFilter) &&
        (t.closed_at ? new Date(t.closed_at).getTime() : new Date(t.opened_at).getTime()) >= cutoff,
    )
  }, [trades.data, range, accountFilter])

  const stats = useMemo(() => {
    const accs = (accounts.data ?? []).filter((a) => accountFilter === 'all' || a.id === accountFilter)
    const initial = accs.reduce((s, a) => s + a.initial_balance, 0)
    const ownTxs = (txs.data ?? []).filter((t) => accountFilter === 'all' || t.account_id === accountFilter)
    const deposits = ownTxs.filter((t) => t.kind === 'DEPOSIT').reduce((s, t) => s + t.amount, 0)
    const withdrawals = ownTxs.filter((t) => t.kind === 'WITHDRAW').reduce((s, t) => s + t.amount, 0)
    const nets = filtered.map((t) => t.net_profit)
    return dashboardStats({
      initial,
      deposits,
      withdrawals,
      nets,
      lots: filtered.map((t) => t.lot),
    })
  }, [accounts.data, txs.data, filtered, accountFilter])

  const curve = useMemo(() => {
    const initial = (accounts.data ?? [])
      .filter((a) => accountFilter === 'all' || a.id === accountFilter)
      .reduce((s, a) => s + a.initial_balance, 0)
    const sorted = [...filtered].sort(
      (a, b) => new Date(a.closed_at ?? a.opened_at).getTime() - new Date(b.closed_at ?? b.opened_at).getTime(),
    )
    const eq = equityCurve(initial, sorted.map((t) => t.net_profit))
    return eq.map((v, i) => ({
      name: i === 0 ? 'Awal' : formatWib(sorted[i - 1].closed_at ?? sorted[i - 1].opened_at).slice(0, 5),
      equity: v,
    }))
  }, [filtered, accounts.data, accountFilter])

  const last5 = useMemo(
    () =>
      [...filtered]
        .filter((t) => t.closed_at)
        .sort((a, b) => new Date(b.closed_at!).getTime() - new Date(a.closed_at!).getTime())
        .slice(0, 5),
    [filtered],
  )

  const totalPips = useMemo(() => {
    // hitung dari harga absolut (per trade: (exit-entry)/pip, dibalik SELL)
    return filtered.reduce((s, t) => {
      if (t.exit_price == null) return s
      const pips = ((t.exit_price - t.entry_price) / t.pip_size) * (t.direction === 'SELL' ? -1 : 1)
      return s + pips
    }, 0)
  }, [filtered])

  if (loading) return <LoadingState />
  if (error) {
    return (
      <ErrorState
        message={error}
        onRetry={() => {
          void accounts.reload()
          void trades.reload()
          void txs.reload()
        }}
      />
    )
  }

  if ((accounts.data ?? []).length === 0) {
    return (
      <>
        <PageHeader title="Dashboard" subtitle="Ringkasan performa trading kamu." />
        <div className="card">
          <EmptyState
            title="Mulai dari membuat akun trading"
            description="Setelah akun Demo/Real dibuat, catat trade pertamamu dan statistik akan muncul di sini."
            icon={<Wallet className="size-6" aria-hidden />}
            action={
              <Link to="/akun" className="btn-primary">
                Buat Akun Trading
              </Link>
            }
          />
        </div>
      </>
    )
  }

  const balByAccount = (accounts.data ?? []).map((a) => ({
    account: a,
    summary: accountSummary(a, trades.data ?? [], txs.data ?? []),
  }))
  const filteredAccounts = (accounts.data ?? []).filter((a) => accountFilter === 'all' || a.id === accountFilter)
  const visibleBalances = balByAccount.filter(
    ({ account }) => accountFilter === 'all' || account.id === accountFilter,
  )
  const cur = displayCurrency(filteredAccounts)
  const curOf = (accountId: string) => currencyOf(accounts.data ?? [], accountId)
  const finalBalance = visibleBalances.reduce((s, v) => s + v.summary.balance, 0)

  return (
    <>
      <PageHeader title="Dashboard" subtitle="Ringkasan performa trading kamu." />

      <div className="mb-5 flex flex-wrap items-center gap-2">
        <div className="flex rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-1" role="group" aria-label="Rentang waktu">
          {RANGES.map((r) => (
            <button
              key={r.key}
              type="button"
              onClick={() => setRange(r.key)}
              aria-pressed={range === r.key}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                range === r.key ? 'bg-plum text-white dark:bg-lime dark:text-plum' : 'muted hover:text-[var(--app-text)]'
              }`}
            >
              {r.key}
            </button>
          ))}
        </div>
        <Select
          value={accountFilter}
          onChange={setAccountFilter}
          compact
          className="w-56"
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
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <StatCard label="Saldo akhir" value={fmtMoney(finalBalance, cur)} icon={<Wallet className="size-4" aria-hidden />} sub={`Dari ${filteredAccounts.length} akun`} />
        <StatCard
          label="Net profit"
          value={fmtMoney(stats.netProfit, cur, true)}
          tone={stats.netProfit > 0 ? 'win' : stats.netProfit < 0 ? 'loss' : 'default'}
          sub={`${stats.netProfitPct > 0 ? '+' : ''}${stats.netProfitPct.toFixed(2)}% dari saldo awal`}
          icon={stats.netProfit >= 0 ? <TrendingUp className="size-4" aria-hidden /> : <TrendingDown className="size-4" aria-hidden />}
        />
        <StatCard label="Total pips" value={totalPips.toFixed(1)} sub={`Total lot ${stats.totalLot.toFixed(2)}`} icon={<Activity className="size-4" aria-hidden />} />
        <StatCard
          label="Win rate"
          value={`${stats.winRate.toFixed(1)}%`}
          progress={stats.winRate}
          sub={`Profit factor: ${profitFactor(filtered.map((t) => t.net_profit)) ?? '—'}`}
          icon={<Target className="size-4" aria-hidden />}
        />
        <StatCard
          label="Max drawdown"
          value={fmtMoney(stats.maxDrawdown.abs, cur)}
          tone={stats.maxDrawdown.abs > 0 ? 'loss' : 'default'}
          sub={`${stats.maxDrawdown.pct.toFixed(2)}% dari puncak equity`}
          icon={<TrendingDown className="size-4" aria-hidden />}
        />
        <StatCard label="Jumlah trade" value={stats.trades} sub={`Rentang: ${range === 'Semua' ? 'semua waktu' : range.toLowerCase()}`} />
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-[1fr_380px]">
        <section className="card p-5">
          <h2 className="text-sm font-extrabold">Equity curve</h2>
          <p className="text-xs faint">Saldo kumulatif dari trade dalam rentang terpilih. Deposit/withdraw tidak ikut.</p>
          <div className="mt-3 h-64">
            {curve.length <= 1 ? (
              <EmptyState title="Belum ada trade di rentang ini" description="Catat trade untuk melihat kurva equity." />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={curve} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="eq" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#6F6BA8" stopOpacity={0.35} />
                      <stop offset="100%" stopColor="#6F6BA8" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--app-border)" vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: 'var(--app-text-3)' }} tickLine={false} axisLine={false} minTickGap={24} />
                  <YAxis
                    tick={{ fontSize: 11, fill: 'var(--app-text-3)' }}
                    tickLine={false}
                    axisLine={false}
                    width={64}
                    tickFormatter={(v: number) => fmtMoney(v, cur)}
                    domain={['auto', 'auto']}
                  />
                  <Tooltip
                    formatter={(v) => [fmtMoney(Number(v), cur), 'Equity']}
                    contentStyle={{
                      background: 'var(--app-surface)',
                      border: '1px solid var(--app-border)',
                      borderRadius: 12,
                      color: 'var(--app-text)',
                      fontSize: 12,
                    }}
                  />
                  <Area type="monotone" dataKey="equity" stroke="#6F6BA8" strokeWidth={2.5} fill="url(#eq)" />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </section>

        <div className="space-y-5">
          <section className="card p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-extrabold">5 trade terakhir</h2>
              <Link to="/riwayat" className="text-xs font-bold text-shell hover:underline">
                Lihat semua
              </Link>
            </div>
            {last5.length === 0 ? (
              <p className="mt-4 text-sm muted">Belum ada trade selesai.</p>
            ) : (
              <ul className="mt-3 divide-y divide-[var(--app-border)]">
                {last5.map((t) => (
                  <li key={t.id} className="flex items-center justify-between gap-2 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold">
                        {t.pair} <span className="text-[11px] font-semibold faint">{t.direction} · {t.lot} lot</span>
                      </p>
                      <p className="text-[11px] faint">{formatWib(t.closed_at!)}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className={`dark-num text-sm font-extrabold ${t.net_profit > 0 ? 'text-[#5f7a12] dark:text-lime' : t.net_profit < 0 ? 'text-[#c2483d] dark:text-loss' : 'muted'}`}>
                        {fmtMoney(t.net_profit, curOf(t.account_id), true)}
                      </span>
                      <OutcomeBadge outcome={t.net_profit > 0 ? 'WIN' : t.net_profit < 0 ? 'LOSS' : 'BE'} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="card p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-extrabold">Transaksi terakhir</h2>
              <Link to="/akun" className="text-xs font-bold text-shell hover:underline">
                Kelola
              </Link>
            </div>
            {(txs.data ?? []).length === 0 ? (
              <p className="mt-4 text-sm muted">Belum ada deposit/withdraw.</p>
            ) : (
              <ul className="mt-3 divide-y divide-[var(--app-border)]">
                {(txs.data ?? [])
                  .slice()
                  .sort((a, b) => new Date(b.occurred_at).getTime() - new Date(a.occurred_at).getTime())
                  .slice(0, 5)
                  .map((t) => (
                    <li key={t.id} className="flex items-center justify-between gap-2 py-2.5 text-sm">
                      <span className="flex items-center gap-2">
                        {t.kind === 'DEPOSIT' ? (
                          <ArrowDownLeft className="size-4 text-[#5f7a12] dark:text-lime" aria-hidden />
                        ) : (
                          <ArrowUpRight className="size-4 text-[#c2483d] dark:text-loss" aria-hidden />
                        )}
                        <span className="font-semibold">{t.kind === 'DEPOSIT' ? 'Deposit' : 'Withdraw'}</span>
                        <span className="text-[11px] faint">{formatWib(t.occurred_at)}</span>
                      </span>
                      <span className="dark-num font-bold">{fmtMoney(t.amount, curOf(t.account_id))}</span>
                    </li>
                  ))}
              </ul>
            )}
            <p className="mt-3 text-[11px] faint">Deposit/withdraw tidak dihitung sebagai profit atau drawdown.</p>
          </section>
        </div>
      </div>

      {/* ringkasan per akun */}
      <section className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {visibleBalances.map(({ account, summary }) => (
          <div key={account.id} className="card flex items-center justify-between gap-3 p-4">
            <div>
              <p className="text-sm font-extrabold">{account.name}</p>
              <p className="text-[11px] faint">
                {account.kind} · batas {account.risk_limit_pct}%{' '}
                {account.status === 'BLOWN_MC' && <Chip tone="loss">MC</Chip>}
              </p>
            </div>
            <div className="text-right">
              <p className="dark-num text-sm font-extrabold">{fmtMoney(summary.balance, account.currency)}</p>
              <p className={`dark-num text-[11px] font-bold ${summary.netProfit >= 0 ? 'text-[#5f7a12] dark:text-lime' : 'text-[#c2483d] dark:text-loss'}`}>
                {fmtMoney(summary.netProfit, account.currency, true)}
              </p>
            </div>
          </div>
        ))}
      </section>
    </>
  )
}
