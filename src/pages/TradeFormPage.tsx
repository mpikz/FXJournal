import { useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { AlertTriangle, ArrowLeft, Save, Trash2, TrendingDown, TrendingUp } from 'lucide-react'
import {
  checklistForTrade,
  createTag,
  createTrade,
  deleteTrade,
  getTrade,
  listAccounts,
  listChecklistRules,
  listTags,
  listTrades,
  listTransactions,
  setTradeChecklist,
  setTradeTags,
  tagIdsForTrade,
  updateTrade,
} from '../lib/api'
import { balanceBeforeAt, balanceBeforeTrade } from '../lib/accounting'
import { fromWibInput, toWibInput } from '../lib/datetime'
import {
  detectRevengeTrading,
  evaluateTrade,
  fmtMoney,
  formatWib,
  fromUsd,
  grossFromPrices,
  isCent,
  netProfit,
  outcomeOf,
  pipValuePerLot,
  toUsd,
} from '../lib/calc'
import { useAsync } from '../lib/useAsync'
import type { Direction, Trade, TradingAccount } from '../lib/types'
import {
  DateTimePicker,
  ConfirmDialog,
  ErrorState,
  Field,
  LoadingState,
  PageHeader,
  OutcomeBadge,
  Select,
  Spinner,
} from '../components/ui'

const PAIR_GROUPS = [
  { label: 'Mayor', pairs: ['EURUSD', 'GBPUSD', 'AUDUSD', 'NZDUSD', 'USDCAD', 'USDCHF'] },
  { label: 'JPY', pairs: ['USDJPY', 'EURJPY', 'GBPJPY', 'AUDJPY'] },
  { label: 'Silang', pairs: ['EURGBP', 'EURAUD'] },
  { label: 'Logam', pairs: ['XAUUSD', 'XAGUSD'] },
]
const ALL_PAIRS = PAIR_GROUPS.flatMap((g) => g.pairs)
// Tombol lot cepat; angka lot tetap bisa diketik manual (mis. hasil Kalkulator Lot Aman).
const QUICK_LOTS = [0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1]

interface FormState {
  accountId: string
  pair: string
  direction: Direction
  lot: string
  openedAt: string
  closedAt: string
  entry: string
  sl: string
  tp: string
  exit: string
  gross: string
  swap: string
  commission: string
  notes: string
  conversionRate: string
}

// Dibuat saat form dibuka supaya jam default tidak basi mengikuti waktu modul dimuat.
function makeEmpty(): FormState {
  const now = toWibInput(new Date())
  return {
    accountId: '',
    pair: 'EURUSD',
    direction: 'BUY',
    lot: '0.10',
    openedAt: now,
    closedAt: now,
    entry: '',
    sl: '',
    tp: '',
    exit: '',
    gross: '',
    swap: '0',
    commission: '0',
    notes: '',
    conversionRate: '',
  }
}

export function TradeFormPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const editing = Boolean(id)

  const accounts = useAsync(() => listAccounts(), [])
  const tags = useAsync(() => listTags(), [])
  const rules = useAsync(() => listChecklistRules(), [])
  const allTrades = useAsync(() => listTrades(), [])
  const txs = useAsync(() => listTransactions(), [])

  const [form, setForm] = useState<FormState>(makeEmpty)
  const [selectedTags, setSelectedTags] = useState<string[]>([])
  const [checkedRules, setCheckedRules] = useState<string[]>([])
  const [newTag, setNewTag] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [askDelete, setAskDelete] = useState(false)
  const [loadedTrade, setLoadedTrade] = useState<Trade | null>(null)

  const loading = accounts.loading || tags.loading || rules.loading || allTrades.loading || txs.loading

  // default akun pertama
  useEffect(() => {
    if (!editing && accounts.data?.length && !form.accountId) {
      setForm((f) => ({ ...f, accountId: accounts.data![0].id }))
    }
  }, [accounts.data, editing, form.accountId])

  // muat trade yang diedit
  useEffect(() => {
    if (!id || !accounts.data) return
    let alive = true
    ;(async () => {
      try {
        const [trade, tagIds, checklist] = await Promise.all([
          getTrade(id),
          tagIdsForTrade(id),
          checklistForTrade(id),
        ])
        if (!alive) return
        const cur = accounts.data?.find((a) => a.id === trade.account_id)?.currency
        setLoadedTrade(trade)
        setSelectedTags(tagIds)
        setCheckedRules(checklist.filter((c) => c.checked).map((c) => c.rule_id))
        setForm({
          accountId: trade.account_id,
          pair: trade.pair,
          direction: trade.direction,
          lot: String(trade.lot),
          openedAt: toWibInput(trade.opened_at),
          closedAt: toWibInput(trade.closed_at),
          entry: String(trade.entry_price),
          sl: trade.sl_price != null ? String(trade.sl_price) : '',
          tp: trade.tp_price != null ? String(trade.tp_price) : '',
          exit: trade.exit_price != null ? String(trade.exit_price) : '',
          gross: String(fromUsd(trade.gross_profit, cur)),
          swap: String(fromUsd(trade.swap, cur)),
          commission: String(fromUsd(trade.commission, cur)),
          notes: trade.notes ?? '',
          conversionRate: '',
        })
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : 'Gagal memuat trade')
      }
    })()
    return () => {
      alive = false
    }
  }, [id, accounts.data])

  const account: TradingAccount | undefined = useMemo(
    () => accounts.data?.find((a) => a.id === form.accountId),
    [accounts.data, form.accountId],
  )

  const num = (v: string) => (v.trim() === '' ? null : Number(v))

  const preview = useMemo(() => {
    if (!account) return null
    const entry = num(form.entry)
    const exit = num(form.exit)
    const lot = num(form.lot) ?? 0
    const pipVal = pipValuePerLot({
      pair: form.pair,
      pipSize: account.pip_size,
      contractSize: account.contract_size,
      price: exit ?? entry,
      conversionRate: num(form.conversionRate),
    })
    let pips: number | null = null
    let autoGross: number | null = null
    if (entry != null && exit != null && pipVal != null) {
      const g = grossFromPrices({ entry, exit, direction: form.direction, lot, pipSize: account.pip_size, pipValuePerLot: pipVal })
      pips = g.pips
      autoGross = g.gross
    }
    const cur = account.currency
    const grossIn = num(form.gross)
    const gross = grossIn != null ? toUsd(grossIn, cur) : autoGross ?? 0
    const swap = toUsd(num(form.swap) ?? 0, cur)
    const commission = toUsd(num(form.commission) ?? 0, cur)
    const net = netProfit(gross, swap, commission)
    // Saldo sebelum trade: untuk trade baru, pakai waktu trade ini (bukan seluruh trade masa depan).
    const tradeAt = fromWibInput(form.closedAt) ?? fromWibInput(form.openedAt) ?? 0
    const balance = loadedTrade
      ? balanceBeforeTrade(account, allTrades.data ?? [], txs.data ?? [], loadedTrade)
      : balanceBeforeAt(account, allTrades.data ?? [], txs.data ?? [], tradeAt)

    const evalRes = evaluateTrade({
      pair: form.pair,
      direction: form.direction,
      lot,
      entry: entry ?? 0,
      exit,
      sl: num(form.sl),
      grossProfit: gross,
      swap,
      commission,
      pipSize: account.pip_size,
      contractSize: account.contract_size,
      priceForConversion: exit ?? entry,
      conversionRate: num(form.conversionRate),
      balanceBefore: balance,
      riskLimitPct: account.risk_limit_pct,
    })

    // revenge trading: trade LOSS terakhir sebelum waktu buka
    const opened = fromWibInput(form.openedAt)
    const prevLoss = (allTrades.data ?? [])
      .filter((t) => t.account_id === account.id && t.closed_at && t.id !== loadedTrade?.id && t.net_profit < 0 && opened && new Date(t.closed_at) <= new Date(opened))
      .sort((a, b) => new Date(b.closed_at!).getTime() - new Date(a.closed_at!).getTime())[0]
    const revenge =
      prevLoss && opened
        ? detectRevengeTrading(
            { closedAt: prevLoss.closed_at!, net: prevLoss.net_profit, lot: prevLoss.lot },
            { openedAt: opened, lot },
            { windowMinutes: account.revenge_window_min, lotMultiplier: account.revenge_lot_multiplier },
          )
        : false

    return {
      pips,
      autoGross,
      gross,
      net,
      outcome: outcomeOf(net),
      hasResult: exit != null || grossIn != null,
      pipVal,
      rMultiple: evalRes.rMultiple,
      plannedRisk: evalRes.plannedRiskUsd,
      impactPct: evalRes.impactPct,
      warnings: evalRes.warnings,
      revenge,
      balance,
    }
  }, [account, form, allTrades.data, txs.data, loadedTrade])

  const warnings = useMemo(() => {
    // Jangan tampilkan peringatan sebelum harga entry diisi.
    if (!preview || form.entry.trim() === '') return []
    const w = [...preview.warnings]
    if (preview.revenge) {
      const wMin = account?.revenge_window_min ?? 60
      const mult = account?.revenge_lot_multiplier ?? 1.5
      w.push(`Indikasi revenge trading (LOSS terakhir ≤${wMin} menit lalu, lot ≥${mult}x)`)
    }
    return w
  }, [preview, account, form.entry])

  const pairGroups = ALL_PAIRS.includes(form.pair)
    ? PAIR_GROUPS
    : [...PAIR_GROUPS, { label: 'Lain', pairs: [form.pair] }]

  function set<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((f) => ({ ...f, [key]: value }))
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!account) return setError('Pilih akun trading dulu')
    if (account.status === 'BLOWN_MC') {
      return setError('Akun BLOWN_MC tidak bisa ditambah/diubah trade. Isi post-mortem saja di halaman Evaluasi.')
    }
    const entry = num(form.entry)
    const lot = num(form.lot)
    if (entry == null) return setError('Entry wajib diisi')
    if (!lot || lot <= 0) return setError('Lot harus lebih dari 0')
    const opened = fromWibInput(form.openedAt)
    if (!opened) return setError('Waktu buka wajib diisi')
    const closed = fromWibInput(form.closedAt)
    if (form.closedAt.trim() && !closed) return setError('Waktu tutup tidak valid')
    if (closed && new Date(closed) < new Date(opened)) return setError('Waktu tutup tidak boleh sebelum waktu buka')

    setBusy(true)
    setError(null)
    try {
      const payload = {
        account_id: account.id,
        pair: form.pair.toUpperCase(),
        direction: form.direction,
        lot,
        opened_at: opened,
        closed_at: closed,
        entry_price: entry,
        sl_price: num(form.sl),
        tp_price: num(form.tp),
        exit_price: num(form.exit),
        gross_profit: preview?.gross ?? 0,
        swap: toUsd(num(form.swap) ?? 0, account.currency),
        commission: toUsd(num(form.commission) ?? 0, account.currency),
        notes: form.notes.trim() || null,
        contract_size: account.contract_size,
        pip_size: account.pip_size,
        risk_limit_pct: account.risk_limit_pct,
      }
      let tradeId = id
      if (id) {
        await updateTrade(id, payload)
      } else {
        const t = await createTrade(payload as never)
        tradeId = t.id
      }
      if (tradeId) {
        await setTradeTags(tradeId, selectedTags)
        await setTradeChecklist(
          tradeId,
          (rules.data ?? []).map((r) => ({ rule_id: r.id, checked: checkedRules.includes(r.id) })),
        )
      }
      navigate('/riwayat')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan trade')
    } finally {
      setBusy(false)
    }
  }

  async function confirmDelete() {
    if (!id) return
    setBusy(true)
    try {
      await deleteTrade(id)
      navigate('/riwayat')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus trade')
      setBusy(false)
    }
  }

  if (loading && !form.accountId) return <LoadingState />
  if (accounts.error) return <ErrorState message={accounts.error} onRetry={() => void accounts.reload()} />

  if ((accounts.data ?? []).length === 0) {
    return (
      <div className="card p-8 text-center">
        <p className="font-bold">Belum ada akun trading</p>
        <p className="mt-1 text-sm muted">Buat akun dulu sebelum mencatat trade.</p>
        <button type="button" className="btn-primary mt-4" onClick={() => navigate('/akun')}>
          Ke halaman Akun
        </button>
      </div>
    )
  }

  return (
    <>
      <PageHeader
        title={editing ? 'Ubah Trade' : 'Catat Trade'}
        subtitle="Semua waktu ditampilkan WIB, disimpan UTC. Order tetap dieksekusi di MT5."
        action={
          <button type="button" className="btn-ghost" onClick={() => navigate(-1)}>
            <ArrowLeft className="size-4" aria-hidden /> Kembali
          </button>
        }
      />

      <form onSubmit={submit} className="grid gap-5 xl:grid-cols-[1fr_340px]">
        <div className="card space-y-5 p-5 md:p-6">
          <Section title="Akun & arah">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Akun" htmlFor="t-account">
                <Select
                  id="t-account"
                  value={form.accountId}
                  onChange={(v) => set('accountId', v)}
                  groups={[
                    {
                      label: 'Akun trading',
                      options: (accounts.data ?? []).map((a) => ({
                        value: a.id,
                        label: `${a.name} (${a.kind})${a.status === 'BLOWN_MC' ? ' · MC' : ''}`,
                        disabled: a.status === 'BLOWN_MC',
                      })),
                    },
                  ]}
                />
              </Field>

              <Field label="Arah" htmlFor="t-dir">
                <div className="grid grid-cols-2 gap-2" role="group" aria-label="Arah">
                  {(['BUY', 'SELL'] as Direction[]).map((d) => (
                    <button
                      key={d}
                      type="button"
                      id={d === 'BUY' ? 't-dir' : undefined}
                      onClick={() => set('direction', d)}
                      className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-sm font-extrabold transition ${
                        form.direction === d
                          ? d === 'BUY'
                            ? 'border-transparent bg-lime text-plum shadow-sm'
                            : 'border-transparent bg-loss text-plum shadow-sm'
                          : 'border-[var(--app-border)] muted hover:border-shell/40 hover:text-[var(--app-text)]'
                      }`}
                      aria-pressed={form.direction === d}
                    >
                      {d === 'BUY' ? <TrendingUp className="size-4" aria-hidden /> : <TrendingDown className="size-4" aria-hidden />}
                      {d}
                    </button>
                  ))}
                </div>
              </Field>

              <Field label="Pair" htmlFor="t-pair">
                <Select
                  id="t-pair"
                  value={form.pair}
                  onChange={(v) => set('pair', v)}
                  groups={pairGroups.map((g) => ({
                    label: g.label,
                    options: g.pairs.map((p) => ({ value: p, label: p })),
                  }))}
                />
              </Field>

              <Field label="Lot" hint="Ketik manual atau pilih lot cepat." htmlFor="t-lot">
                <input
                  id="t-lot"
                  className="app-input dark-num"
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  min="0.01"
                  required
                  value={form.lot}
                  onChange={(e) => set('lot', e.target.value)}
                />
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {QUICK_LOTS.map((v) => {
                    const active = Number(form.lot) === v
                    return (
                      <button
                        key={v}
                        type="button"
                        onClick={() => set('lot', String(v))}
                        aria-pressed={active}
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold transition ${
                          active
                            ? 'bg-plum text-white dark:bg-lime dark:text-plum'
                            : 'bg-[var(--app-surface-2)] muted hover:text-[var(--app-text)]'
                        }`}
                      >
                        {v}
                      </button>
                    )
                  })}
                </div>
              </Field>
            </div>
          </Section>

          <Section title="Waktu (WIB)">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Waktu buka" htmlFor="t-open">
                <DateTimePicker id="t-open" value={form.openedAt} onChange={(v) => set('openedAt', v)} withTime />
              </Field>

              <Field label="Waktu tutup" htmlFor="t-close">
                <DateTimePicker id="t-close" value={form.closedAt} onChange={(v) => set('closedAt', v)} withTime />
              </Field>
            </div>
          </Section>

          <Section title="Harga & hasil">
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Field label="Entry" htmlFor="t-entry">
                  <input id="t-entry" className="app-input" type="number" step="0.00001" required value={form.entry} onChange={(e) => set('entry', e.target.value)} />
                </Field>

                <Field label="SL (awal)" htmlFor="t-sl">
                  <input id="t-sl" className="app-input" type="number" step="0.00001" value={form.sl} onChange={(e) => set('sl', e.target.value)} placeholder="Kosong = tanpa SL" />
                </Field>

                <Field label="TP" htmlFor="t-tp">
                  <input id="t-tp" className="app-input" type="number" step="0.00001" value={form.tp} onChange={(e) => set('tp', e.target.value)} />
                </Field>

                <Field label="Exit" htmlFor="t-exit">
                  <input id="t-exit" className="app-input" type="number" step="0.00001" value={form.exit} onChange={(e) => set('exit', e.target.value)} />
                </Field>
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <Field label={`Gross profit/loss (${isCent(account?.currency) ? 'cent' : 'USD'})`} hint="Kosongkan = dihitung otomatis dari harga." htmlFor="t-gross">
                  <input id="t-gross" className="app-input" type="number" step="0.01" value={form.gross} onChange={(e) => set('gross', e.target.value)} placeholder={preview?.autoGross != null ? `otomatis ${fromUsd(preview.autoGross, account?.currency).toFixed(2)}` : ''} />
                </Field>

                <Field label="Swap" htmlFor="t-swap">
                  <input id="t-swap" className="app-input" type="number" step="0.01" value={form.swap} onChange={(e) => set('swap', e.target.value)} />
                </Field>

                <Field label="Komisi" hint="Selalu dikurangi sebagai nilai absolut." htmlFor="t-comm">
                  <input id="t-comm" className="app-input" type="number" step="0.01" value={form.commission} onChange={(e) => set('commission', e.target.value)} />
                </Field>

                {preview?.pipVal == null && (
                  <Field label="Kurs konversi quote→USD" hint="Wajib untuk pair silang (mis. EURGBP)." htmlFor="t-conv">
                    <input id="t-conv" className="app-input" type="number" step="0.00001" value={form.conversionRate} onChange={(e) => set('conversionRate', e.target.value)} />
                  </Field>
                )}
              </div>
            </div>
          </Section>

          <Section title="Catatan">
            <Field label="Setup, alasan entry, emosi…" htmlFor="t-notes">
              <textarea id="t-notes" className="app-input min-h-20" value={form.notes} onChange={(e) => set('notes', e.target.value)} placeholder="Contoh: entry di support H4 setelah retest, risiko 1%" />
            </Field>
          </Section>

          <Section title="Checklist sebelum entry">
            <div className="rounded-2xl bg-[var(--app-surface-2)] p-4">
            {(rules.data ?? []).length === 0 ? (
              <p className="mt-2 text-xs muted">Belum ada aturan. Tambahkan di halaman Evaluasi.</p>
            ) : (
              <ul className="mt-2 grid gap-1.5 sm:grid-cols-2">
                {(rules.data ?? []).map((r) => (
                  <li key={r.id}>
                    <label className="flex cursor-pointer items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        className="size-4 accent-[var(--color-plum)]"
                        checked={checkedRules.includes(r.id)}
                        onChange={(e) =>
                          setCheckedRules((cur) => (e.target.checked ? [...cur, r.id] : cur.filter((x) => x !== r.id)))
                        }
                      />
                      {r.label}
                    </label>
                  </li>
                ))}
              </ul>
            )}
            </div>
          </Section>

          <Section title="Tag pelanggaran">
            <div className="flex flex-wrap gap-2">
              {(tags.data ?? []).map((t) => {
                const on = selectedTags.includes(t.id)
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSelectedTags((cur) => (on ? cur.filter((x) => x !== t.id) : [...cur, t.id]))}
                    className={`rounded-full border px-3 py-1 text-xs font-bold transition ${
                      on ? 'border-transparent bg-plum text-white dark:bg-lime dark:text-plum' : 'border-[var(--app-border)] muted'
                    }`}
                    aria-pressed={on}
                  >
                    {t.name}
                  </button>
                )
              })}
            </div>
            <div className="mt-2 flex gap-2">
              <input className="app-input max-w-60 !py-1.5 text-xs" placeholder="Tag baru…" value={newTag} onChange={(e) => setNewTag(e.target.value)} />
              <button
                type="button"
                className="btn-ghost !py-1.5 text-xs"
                onClick={async () => {
                  if (!newTag.trim()) return
                  try {
                    const t = await createTag(newTag.trim())
                    setNewTag('')
                    await tags.reload()
                    setSelectedTags((cur) => [...cur, t.id])
                  } catch (e) {
                    setError(e instanceof Error ? e.message : 'Gagal menambah tag')
                  }
                }}
              >
                Tambah
              </button>
            </div>
          </Section>
        </div>

        {/* Panel hasil real-time */}
        <aside className="space-y-4 xl:sticky xl:top-20 xl:self-start">
          <div className="card p-5">
            <p className="text-xs font-bold uppercase tracking-wide faint">Hasil (real-time)</p>
            <div className="mt-3 flex items-center justify-between">
              <p className={`dark-num text-3xl font-extrabold ${preview?.hasResult && preview.net > 0 ? 'text-[#5f7a12] dark:text-lime' : preview?.hasResult && preview.net < 0 ? 'text-[#c2483d] dark:text-loss' : ''}`}>
                {preview?.hasResult ? fmtMoney(preview.net, account?.currency, true) : '—'}
              </p>
              {preview?.hasResult && <OutcomeBadge outcome={preview.outcome} />}
            </div>
            <dl className="mt-4 space-y-2 text-sm">
              <Row label="Pips" value={preview?.pips != null ? preview.pips.toFixed(1) : '—'} />
              <Row label="Gross" value={preview?.hasResult ? fmtMoney(preview.gross, account?.currency, true) : '—'} />
              <Row label="Net" value={preview?.hasResult ? fmtMoney(preview.net, account?.currency, true) : '—'} />
              <Row label="R-multiple" value={preview?.rMultiple != null ? `${preview.rMultiple.toFixed(2)}R` : '—'} />
              <Row label="% dampak saldo" value={preview?.impactPct != null ? `${preview.impactPct.toFixed(2)}%` : '—'} />
              <Row label="Risiko rencana" value={preview?.plannedRisk != null ? fmtMoney(preview.plannedRisk, account?.currency) : '—'} />
              <Row label="Nilai pip / lot" value={preview?.pipVal != null ? fmtMoney(preview.pipVal, account?.currency) : 'butuh kurs'} />
              <Row label="Saldo sebelum trade" value={preview ? fmtMoney(preview.balance, account?.currency) : '—'} />
            </dl>

            {warnings.length > 0 && (
              <ul className="mt-4 space-y-1.5" aria-label="Peringatan">
                {warnings.map((w) => (
                  <li key={w} className="flex items-start gap-2 rounded-xl bg-loss/15 px-3 py-2 text-xs font-semibold text-plum dark:text-loss">
                    <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                    {w}
                  </li>
                ))}
              </ul>
            )}

            {account && (
              <p className="mt-4 text-[11px] faint">
                Pip {account.pip_size} · contract {account.contract_size.toLocaleString('id-ID')} · batas risiko {account.risk_limit_pct}%
              </p>
            )}
          </div>

          {error && <p className="rounded-xl bg-loss/20 px-3 py-2 text-xs font-semibold text-plum dark:text-loss" role="alert">{error}</p>}

          <div className="flex gap-2">
            <button type="submit" className="btn-primary flex-1" disabled={busy}>
              {busy ? <Spinner className="size-4" /> : <Save className="size-4" aria-hidden />}
              {editing ? 'Simpan Perubahan' : 'Simpan Trade'}
            </button>
            {editing && (
              <button type="button" className="btn-ghost text-[#c2483d] dark:text-loss" onClick={() => setAskDelete(true)} disabled={busy}>
                <Trash2 className="size-4" aria-hidden />
              </button>
            )}
          </div>
          {editing && loadedTrade && <p className="text-center text-[11px] faint">Dibuat {formatWib(loadedTrade.created_at)}</p>}
        </aside>
      </form>

      <ConfirmDialog
        open={askDelete}
        title="Hapus trade?"
        message="Trade ini beserta tag dan checklist-nya akan dihapus permanen."
        busy={busy}
        onCancel={() => setAskDelete(false)}
        onConfirm={() => void confirmDelete()}
      />
    </>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="mb-2.5 text-sm font-extrabold">{title}</h2>
      {children}
    </section>
  )
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <dt className="muted">{label}</dt>
      <dd className="dark-num font-bold">{value}</dd>
    </div>
  )
}
