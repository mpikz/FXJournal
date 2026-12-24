import { useMemo, useState } from 'react'
import { ArrowDownLeft, ArrowUpRight, Pencil, Plus, Trash2, Wallet } from 'lucide-react'
import {
  addTransaction,
  deleteAccount,
  deleteTransaction,
  listAccounts,
  listTransactions,
  listTrades,
  upsertAccount,
} from '../lib/api'
import { accountSummary } from '../lib/accounting'
import { defaultContractSize, defaultPipSize, displayCurrency, fmtMoney, formatWib, fromUsd, isCent, toUsd } from '../lib/calc'
import { fromWibInput, toWibInput } from '../lib/datetime'
import { useAsync } from '../lib/useAsync'
import type { TradingAccount, TxKind } from '../lib/types'
import {
  Chip,
  ConfirmDialog,
  DateTimePicker,
  EmptyState,
  ErrorState,
  Field,
  LoadingState,
  Modal,
  PageHeader,
  Select,
  Spinner,
  StatCard,
} from '../components/ui'

const PAIR_HINT = 'Contract size & ukuran pip mengikuti pair yang sering dipakai akun ini (bisa diubah).'

export function AccountsPage() {
  const accounts = useAsync(() => listAccounts(), [])
  const trades = useAsync(() => listTrades(), [])
  const txs = useAsync(() => listTransactions(), [])

  const loading = accounts.loading || trades.loading || txs.loading
  const error = accounts.error || trades.error || txs.error

  const [editing, setEditing] = useState<TradingAccount | null>(null)
  const [creating, setCreating] = useState(false)
  const [txFor, setTxFor] = useState<TradingAccount | null>(null)
  const [deleting, setDeleting] = useState<TradingAccount | null>(null)
  const [deletingTx, setDeletingTx] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const reloadAll = () => {
    void accounts.reload()
    void trades.reload()
    void txs.reload()
  }

  const summaries = useMemo(() => {
    const map = new Map<string, ReturnType<typeof accountSummary>>()
    for (const a of accounts.data ?? []) map.set(a.id, accountSummary(a, trades.data ?? [], txs.data ?? []))
    return map
  }, [accounts.data, trades.data, txs.data])

  const totalBalance = [...summaries.values()].reduce((s, v) => s + v.balance, 0)

  return (
    <>
      <PageHeader
        title="Akun Trading"
        subtitle="Satu user bisa punya banyak akun Demo/Real. Order tetap dieksekusi di MT5."
        action={
          <button type="button" className="btn-primary" onClick={() => setCreating(true)}>
            <Plus className="size-4" aria-hidden /> Tambah Akun
          </button>
        }
      />

      {actionError && (
        <p className="mb-4 rounded-xl bg-loss/20 px-3 py-2 text-xs font-semibold text-plum dark:text-loss" role="alert">
          {actionError}
        </p>
      )}

      {loading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState message={error} onRetry={reloadAll} />
      ) : (accounts.data ?? []).length === 0 ? (
        <div className="card">
          <EmptyState
            title="Belum ada akun trading"
            description="Tambahkan akun Demo/Real dulu, lalu mulai catat trade."
            icon={<Wallet className="size-6" aria-hidden />}
            action={
              <button type="button" className="btn-primary" onClick={() => setCreating(true)}>
                Tambah Akun
              </button>
            }
          />
        </div>
      ) : (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Total Saldo Semua Akun" value={fmtMoney(totalBalance, displayCurrency(accounts.data ?? []))} />
            <StatCard label="Jumlah Akun" value={accounts.data?.length ?? 0} />
            <StatCard
              label="Akun Blown MC"
              value={(accounts.data ?? []).filter((a) => a.status === 'BLOWN_MC').length}
              tone="loss"
            />
            <StatCard
              label="Trade Tercatat"
              value={trades.data?.length ?? 0}
            />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            {(accounts.data ?? []).map((a) => {
              const s = summaries.get(a.id)!
              return (
                <article key={a.id} className="card p-5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h2 className="text-lg font-extrabold">{a.name}</h2>
                      <p className="text-xs faint">
                        {a.kind === 'REAL' ? 'Real' : 'Demo'}
                        {isCent(a.currency) ? ' · Cent' : ''}
                        {a.broker ? ` · ${a.broker}` : ''} · batas risiko {a.risk_limit_pct}%
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
                      <Chip tone={a.status === 'BLOWN_MC' ? 'loss' : 'win'}>
                        {a.status === 'BLOWN_MC' ? 'BLOWN MC' : 'AKTIF'}
                      </Chip>
                    </div>
                  </div>

                  <p className="dark-num mt-4 text-3xl font-extrabold">{fmtMoney(s.balance, a.currency)}</p>
                  <p className="text-xs muted">
                    Saldo awal {fmtMoney(a.initial_balance, a.currency)} · Net {fmtMoney(s.netProfit, a.currency, true)} · Deposit{' '}
                    {fmtMoney(s.deposits, a.currency)} · Withdraw {fmtMoney(s.withdrawals, a.currency)}
                  </p>

                  {a.status === 'BLOWN_MC' && (
                    <p className="mt-3 rounded-xl bg-loss/20 px-3 py-2 text-xs font-semibold text-plum dark:text-loss">
                      Akun MC: trade baru otomatis ditolak database. Arsip &amp; post-mortem tetap tersedia.
                    </p>
                  )}

                  <div className="mt-4 flex flex-wrap gap-2">
                    <button type="button" className="btn-ghost !py-2 text-xs" onClick={() => setTxFor(a)}>
                      <ArrowDownLeft className="size-4" aria-hidden /> Deposit / Withdraw
                    </button>
                    <button type="button" className="btn-ghost !py-2 text-xs" onClick={() => setEditing(a)}>
                      <Pencil className="size-4" aria-hidden /> Ubah
                    </button>
                    <button
                      type="button"
                      className="btn-ghost !py-2 text-xs text-[#c2483d] dark:text-loss"
                      onClick={() => setDeleting(a)}
                    >
                      <Trash2 className="size-4" aria-hidden /> Hapus
                    </button>
                  </div>

                  <details className="mt-4 rounded-xl border border-[var(--app-border)] px-3 py-2">
                    <summary className="cursor-pointer text-xs font-bold muted">
                      Riwayat transaksi ({(txs.data ?? []).filter((t) => t.account_id === a.id).length})
                    </summary>
                    <ul className="mt-2 space-y-1.5">
                      {(txs.data ?? [])
                        .filter((t) => t.account_id === a.id)
                        .slice()
                        .reverse()
                        .map((t) => (
                          <li key={t.id} className="flex items-center justify-between gap-2 text-xs">
                            <span className="flex items-center gap-1.5">
                              {t.kind === 'DEPOSIT' ? (
                                <ArrowDownLeft className="size-3.5 text-[#5f7a12] dark:text-lime" aria-hidden />
                              ) : (
                                <ArrowUpRight className="size-3.5 text-[#c2483d] dark:text-loss" aria-hidden />
                              )}
                              <span className="font-semibold">{t.kind === 'DEPOSIT' ? 'Deposit' : 'Withdraw'}</span>
                              <span className="faint">{formatWib(t.occurred_at)}</span>
                            </span>
                            <span className="flex items-center gap-2">
                              <span className="dark-num font-bold">{fmtMoney(t.amount, a.currency)}</span>
                              <button
                                type="button"
                                className="faint hover:text-loss"
                                aria-label="Hapus transaksi"
                                onClick={() => setDeletingTx(t.id)}
                              >
                                <Trash2 className="size-3.5" aria-hidden />
                              </button>
                            </span>
                          </li>
                        ))}
                      {(txs.data ?? []).filter((t) => t.account_id === a.id).length === 0 && (
                        <li className="text-xs faint">Belum ada transaksi.</li>
                      )}
                    </ul>
                  </details>
                </article>
              )
            })}
          </div>
        </div>
      )}

      {(creating || editing) && (
        <AccountForm
          account={editing}
          onClose={() => {
            setCreating(false)
            setEditing(null)
          }}
          onSaved={() => {
            setCreating(false)
            setEditing(null)
            reloadAll()
          }}
        />
      )}

      {txFor && (
        <TxForm
          account={txFor}
          onClose={() => setTxFor(null)}
          onSaved={() => {
            setTxFor(null)
            reloadAll()
          }}
        />
      )}

      <ConfirmDialog
        open={!!deleting}
        title="Hapus akun?"
        message={`Akun "${deleting?.name}" beserta SEMUA trade, transaksi, dan post-mortem-nya akan dihapus permanen.`}
        busy={busy}
        onCancel={() => setDeleting(null)}
        onConfirm={async () => {
          if (!deleting) return
          setBusy(true)
          setActionError(null)
          try {
            await deleteAccount(deleting.id)
            setDeleting(null)
            reloadAll()
          } catch (e) {
            setDeleting(null)
            setActionError(e instanceof Error ? e.message : 'Gagal menghapus akun')
          } finally {
            setBusy(false)
          }
        }}
      />

      <ConfirmDialog
        open={!!deletingTx}
        title="Hapus transaksi?"
        message="Transaksi deposit/withdraw ini akan dihapus. Saldo akun dihitung ulang."
        busy={busy}
        onCancel={() => setDeletingTx(null)}
        onConfirm={async () => {
          if (!deletingTx) return
          setBusy(true)
          setActionError(null)
          try {
            await deleteTransaction(deletingTx)
            setDeletingTx(null)
            reloadAll()
          } catch (e) {
            setDeletingTx(null)
            setActionError(e instanceof Error ? e.message : 'Gagal menghapus transaksi')
          } finally {
            setBusy(false)
          }
        }}
      />
    </>
  )
}

function AccountForm({
  account,
  onClose,
  onSaved,
}: {
  account: TradingAccount | null
  onClose: () => void
  onSaved: () => void
}) {
  const [name, setName] = useState(account?.name ?? '')
  const [kind, setKind] = useState<TradingAccount['kind']>(account?.kind ?? 'DEMO')
  const [status, setStatus] = useState<TradingAccount['status']>(account?.status ?? 'ACTIVE')
  const [currency, setCurrency] = useState<TradingAccount['currency']>(account?.currency ?? 'USD')

  // Ganti mata uang saat edit: angka saldo awal yang sudah diketik dipertahankan nilainya.
  function changeCurrency(next: TradingAccount['currency']) {
    setInitial(String(fromUsd(toUsd(Number(initial) || 0, currency), next)))
    setCurrency(next)
  }
  const [broker, setBroker] = useState(account?.broker ?? '')
  const [initial, setInitial] = useState(String(fromUsd(account?.initial_balance ?? 1000, account?.currency ?? 'USD')))
  const [risk, setRisk] = useState(String(account?.risk_limit_pct ?? 1))
  const [contract, setContract] = useState(String(account?.contract_size ?? 100000))
  const [pip, setPip] = useState(String(account?.pip_size ?? 0.0001))
  const [revengeMin, setRevengeMin] = useState(String(account?.revenge_window_min ?? 60))
  const [revengeMult, setRevengeMult] = useState(String(account?.revenge_lot_multiplier ?? 1.5))
  const [samplePair, setSamplePair] = useState('EURUSD')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  function applyPairDefaults(pair: string) {
    setSamplePair(pair)
    setContract(String(defaultContractSize(pair)))
    setPip(String(defaultPipSize(pair)))
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setBusy(true)
    try {
      await upsertAccount({
        ...(account ? { id: account.id } : {}),
        name: name.trim(),
        kind,
        status,
        currency,
        broker: broker.trim() || null,
        initial_balance: toUsd(Number(initial), currency),
        risk_limit_pct: Number(risk),
        contract_size: Number(contract),
        pip_size: Number(pip),
        revenge_window_min: Number(revengeMin),
        revenge_lot_multiplier: Number(revengeMult),
        ...(status === 'BLOWN_MC' && account?.status !== 'BLOWN_MC' ? { blown_at: new Date().toISOString() } : {}),
        ...(status === 'ACTIVE' ? { blown_at: null } : {}),
      })
      onSaved()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan akun')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal open onClose={onClose} title={account ? 'Ubah Akun' : 'Tambah Akun'} wide>
      <form onSubmit={submit} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Nama akun" htmlFor="acc-name">
            <input id="acc-name" className="app-input" required value={name} onChange={(e) => setName(e.target.value)} placeholder="Contoh: Real XAUUSD" />
          </Field>
          <Field label="Broker (opsional)" htmlFor="acc-broker">
            <input id="acc-broker" className="app-input" value={broker} onChange={(e) => setBroker(e.target.value)} placeholder="Contoh: Exness" />
          </Field>
          <Field label="Jenis akun" htmlFor="acc-kind">
            <Select
              id="acc-kind"
              value={kind}
              onChange={(v) => setKind(v as TradingAccount['kind'])}
              groups={[
                {
                  label: '',
                  options: [
                    { value: 'DEMO', label: 'Demo' },
                    { value: 'REAL', label: 'Real' },
                  ],
                },
              ]}
            />
          </Field>
          <Field label="Status akun" htmlFor="acc-status">
            <Select
              id="acc-status"
              value={status}
              onChange={(v) => setStatus(v as TradingAccount['status'])}
              groups={[
                {
                  label: '',
                  options: [
                    { value: 'ACTIVE', label: 'AKTIF' },
                    { value: 'BLOWN_MC', label: 'BLOWN MC' },
                  ],
                },
              ]}
            />
          </Field>
          <Field label="Mata uang akun" hint="Cent = akun broker bersatuan sen (100 cent = $1)." htmlFor="acc-currency">
            <Select
              id="acc-currency"
              value={currency}
              onChange={(v) => changeCurrency(v as TradingAccount['currency'])}
              groups={[
                {
                  label: '',
                  options: [
                    { value: 'USD', label: 'Standard (USD)' },
                    { value: 'USC', label: 'Cent (USC)' },
                  ],
                },
              ]}
            />
          </Field>
          <Field
            label={`Saldo awal (${isCent(currency) ? 'cent' : 'USD'})`}
            hint={isCent(currency) ? 'Ditampilkan dan dihitung otomatis: 1 USD = 100 cent.' : undefined}
            htmlFor="acc-init"
          >
            <input id="acc-init" className="app-input" type="number" step="0.01" min="0" required value={initial} onChange={(e) => setInitial(e.target.value)} />
          </Field>
          <Field label="Batas risiko per trade (%)" htmlFor="acc-risk">
            <input id="acc-risk" className="app-input" type="number" step="0.01" min="0.01" max="100" required value={risk} onChange={(e) => setRisk(e.target.value)} />
          </Field>
          <Field label="Contract size" hint={PAIR_HINT} htmlFor="acc-contract">
            <input id="acc-contract" className="app-input" type="number" step="0.01" min="0.01" required value={contract} onChange={(e) => setContract(e.target.value)} />
          </Field>
          <Field label="Ukuran pip" htmlFor="acc-pip">
            <input id="acc-pip" className="app-input" type="number" step="0.00001" min="0.00001" required value={pip} onChange={(e) => setPip(e.target.value)} />
          </Field>
          <Field label="Jendela revenge trading (menit)" hint="Trade baru dalam rentang ini setelah LOSS dianggap indikasi revenge." htmlFor="acc-rmin">
            <input id="acc-rmin" className="app-input" type="number" step="1" min="1" required value={revengeMin} onChange={(e) => setRevengeMin(e.target.value)} />
          </Field>
          <Field label="Pengali lot revenge" hint="Lot minimal relatif terhadap trade LOSS sebelumnya." htmlFor="acc-rmult">
            <input id="acc-rmult" className="app-input" type="number" step="0.1" min="1" required value={revengeMult} onChange={(e) => setRevengeMult(e.target.value)} />
          </Field>
        </div>

        <div className="rounded-xl bg-[var(--app-surface-2)] p-3">
          <p className="app-label !mb-2">Isi cepat dari pair</p>
          <div className="flex flex-wrap gap-2">
            {['EURUSD', 'USDJPY', 'XAUUSD', 'GBPUSD'].map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => applyPairDefaults(p)}
                className={`rounded-full px-3 py-1 text-xs font-bold transition ${
                  samplePair === p ? 'bg-plum text-white dark:bg-lime dark:text-plum' : 'bg-[var(--app-surface)] muted hover:text-[var(--app-text)]'
                }`}
              >
                {p}
              </button>
            ))}
          </div>
          <p className="mt-2 text-[11px] faint">
            Forex 100000 / 0.0001 · JPY 100000 / 0.01 · XAUUSD 100 / 0.1. Angka ini bisa diubah manual.
          </p>
        </div>

        {error && <p className="rounded-xl bg-loss/20 px-3 py-2 text-xs font-semibold text-plum dark:text-loss">{error}</p>}
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" className="btn-ghost" onClick={onClose} disabled={busy}>
            Batal
          </button>
          <button type="submit" className="btn-primary" disabled={busy}>
            {busy && <Spinner className="size-4" />}
            Simpan
          </button>
        </div>
      </form>
    </Modal>
  )
}

function TxForm({
  account,
  onClose,
  onSaved,
}: {
  account: TradingAccount
  onClose: () => void
  onSaved: () => void
}) {
  const [kind, setKind] = useState<TxKind>('DEPOSIT')
  const [amount, setAmount] = useState('')
  const [note, setNote] = useState('')
  const [when, setWhen] = useState(() => toWibInput(new Date()))
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    const n = Number(amount)
    if (!(n > 0)) return setError('Nominal harus lebih dari 0')
    const occurredAt = fromWibInput(when)
    if (!occurredAt) return setError('Waktu tidak valid')
    setBusy(true)
    try {
      await addTransaction({
        account_id: account.id,
        kind,
        amount: toUsd(n, account.currency),
        occurred_at: occurredAt,
        note: note.trim() || null,
      } as never)
      onSaved()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan transaksi')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal open onClose={onClose} title={`Deposit / Withdraw · ${account.name}`}>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Jenis" htmlFor="tx-kind">
          <Select
            id="tx-kind"
            value={kind}
            onChange={(v) => setKind(v as TxKind)}
            groups={[
              {
                label: '',
                options: [
                  { value: 'DEPOSIT', label: 'Deposit (tambah saldo)' },
                  { value: 'WITHDRAW', label: 'Withdraw (tarik saldo)' },
                ],
              },
            ]}
          />
        </Field>
        <Field
          label={`Nominal (${isCent(account.currency) ? 'cent' : 'USD'})`}
          hint={isCent(account.currency) ? '100 cent = $1, dikonversi otomatis saat disimpan.' : undefined}
          htmlFor="tx-amount"
        >
          <input id="tx-amount" className="app-input" type="number" step="0.01" min="0.01" required value={amount} onChange={(e) => setAmount(e.target.value)} />
        </Field>
        <Field label="Waktu (WIB)" htmlFor="tx-when">
          <DateTimePicker id="tx-when" value={when} onChange={setWhen} withTime />
        </Field>
        <Field label="Catatan (opsional)" htmlFor="tx-note">
          <input id="tx-note" className="app-input" value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
        <p className="text-[11px] faint">Deposit/withdraw tidak dihitung sebagai profit atau drawdown.</p>
        {error && <p className="rounded-xl bg-loss/20 px-3 py-2 text-xs font-semibold text-plum dark:text-loss">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-ghost" onClick={onClose} disabled={busy}>
            Batal
          </button>
          <button type="submit" className="btn-primary" disabled={busy}>
            {busy && <Spinner className="size-4" />}
            Simpan
          </button>
        </div>
      </form>
    </Modal>
  )
}
