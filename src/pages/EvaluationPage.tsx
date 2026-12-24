import { useMemo, useState } from 'react'
import { AlertTriangle, Ban, Flame, ListChecks, Plus, Target, Trash2 } from 'lucide-react'
import {
  addPostmortem,
  createChecklistRule,
  deleteChecklistRule,
  deletePostmortem,
  listAccounts,
  listChecklistRules,
  listPostmortems,
  listTradesWithTags,
} from '../lib/api'
import { currencyOf, displayCurrency, fmtMoney, formatWib, isMistakeLoss, longestLosingStreak, rankMistakes } from '../lib/calc'
import { useAsync } from '../lib/useAsync'
import type { TradingAccount } from '../lib/types'
import {
  Chip,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Field,
  LoadingState,
  Modal,
  OutcomeBadge,
  PageHeader,
  Select,
  Spinner,
  StatCard,
} from '../components/ui'

export function EvaluationPage() {
  const trades = useAsync(() => listTradesWithTags(), [])
  const accounts = useAsync(() => listAccounts(), [])
  const postmortems = useAsync(() => listPostmortems(), [])
  const rules = useAsync(() => listChecklistRules(), [])

  const [accountFilter, setAccountFilter] = useState('all')
  const [newRule, setNewRule] = useState('')
  const [ruleBusy, setRuleBusy] = useState(false)
  const [pmFor, setPmFor] = useState<TradingAccount | null>(null)
  const [deletingPm, setDeletingPm] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const loading = trades.loading || accounts.loading || postmortems.loading || rules.loading
  const firstError = trades.error || accounts.error || postmortems.error || rules.error

  const scopedTrades = useMemo(
    () => (trades.data ?? []).filter((t) => accountFilter === 'all' || t.account_id === accountFilter),
    [trades.data, accountFilter],
  )

  const ev = useMemo(() => {
    const closed = scopedTrades.filter((t) => t.closed_at)
    let validLoss = 0
    let validLossSum = 0
    let mistakeLoss = 0
    let mistakeLossSum = 0
    let checklistDone = 0
    let checklistTracked = 0
    for (const t of closed) {
      if (t.checklistTotal > 0) {
        checklistTracked++
        if (t.checklistChecked >= t.checklistTotal) checklistDone++
      }
      if (t.net_profit >= 0) continue
      if (isMistakeLoss(t.net_profit, t.tags.length)) {
        mistakeLoss++
        mistakeLossSum += Math.abs(t.net_profit)
      } else {
        validLoss++
        validLossSum += Math.abs(t.net_profit)
      }
    }
    const sorted = [...closed].sort(
      (a, b) => new Date(a.closed_at!).getTime() - new Date(b.closed_at!).getTime(),
    )
    const ranked = rankMistakes(sorted.map((t) => ({ net: t.net_profit, tags: t.tags.map((x) => x.name) })))
    return {
      validLoss,
      validLossSum,
      mistakeLoss,
      mistakeLossSum,
      checklistDone,
      checklistTracked,
      ranked,
      streak: longestLosingStreak(sorted.map((t) => t.net_profit)),
      mistakeTrades: sorted.filter((t) => isMistakeLoss(t.net_profit, t.tags.length)),
    }
  }, [scopedTrades])

  const blownAccounts = (accounts.data ?? []).filter((a) => a.status === 'BLOWN_MC')
  const cur = displayCurrency(
    (accounts.data ?? []).filter((a) => accountFilter === 'all' || a.id === accountFilter),
  )
  const curOf = (accountId: string) => currencyOf(accounts.data ?? [], accountId)

  if (loading) return <LoadingState />
  if (firstError) {
    return (
      <ErrorState
        message={firstError}
        onRetry={() => {
          void trades.reload()
          void accounts.reload()
          void postmortems.reload()
        }}
      />
    )
  }

  return (
    <>
      <PageHeader
        title="Evaluasi"
        subtitle="Bukan cuma berapa rugi, tapi kenapa rugi."
        action={
          <Select
            value={accountFilter}
            onChange={setAccountFilter}
            compact
            className="w-52"
            ariaLabel="Filter akun evaluasi"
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
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <StatCard
          label="Valid Loss"
          value={<span className="text-[#5f7a12] dark:text-lime">{ev.validLoss}</span>}
          sub={`${fmtMoney(ev.validLossSum, cur)} · sesuai plan`}
          icon={<Target className="size-4" aria-hidden />}
        />
        <StatCard
          label="Mistake Loss"
          value={<span className="text-[#c2483d] dark:text-loss">{ev.mistakeLoss}</span>}
          sub={`${fmtMoney(ev.mistakeLossSum, cur)} · ada tag pelanggaran`}
          tone="loss"
          icon={<AlertTriangle className="size-4" aria-hidden />}
        />
        <StatCard
          label="Losing streak"
          value={ev.streak}
          sub="terpanjang · trade LOSS beruntun"
          icon={<Flame className="size-4" aria-hidden />}
        />
        <StatCard
          label="Rasio disiplin"
          value={
            ev.validLoss + ev.mistakeLoss === 0
              ? '—'
              : `${Math.round((ev.validLoss / (ev.validLoss + ev.mistakeLoss)) * 100)}%`
          }
          sub="Valid / total loss"
          icon={<ListChecks className="size-4" aria-hidden />}
        />
        <StatCard
          label="Checklist patuh"
          value={
            ev.checklistTracked === 0
              ? '—'
              : `${Math.round((ev.checklistDone / ev.checklistTracked) * 100)}%`
          }
          sub={
            ev.checklistTracked === 0
              ? 'Belum ada trade ber-checklist'
              : `${ev.checklistDone} dari ${ev.checklistTracked} trade lengkap`
          }
          icon={<ListChecks className="size-4" aria-hidden />}
        />
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-[1fr_380px]">
        <section className="card p-5">
          <h2 className="text-sm font-extrabold">Ranking kesalahan termahal</h2>
          <p className="text-xs faint">Total kerugian per tag pelanggaran, dari trade LOSS.</p>
          {ev.ranked.length === 0 ? (
            <div className="mt-4">
              <EmptyState title="Belum ada mistake loss" description="Loss dengan tag pelanggaran akan diranking di sini." />
            </div>
          ) : (
            <ol className="mt-4 space-y-2.5">
              {ev.ranked.map((r, i) => {
                const max = ev.ranked[0].totalLoss || 1
                return (
                  <li key={r.tag} className="flex items-center gap-3">
                    <span className="w-6 text-center text-sm font-black faint">{i + 1}</span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-sm font-bold">{r.tag}</span>
                        <span className="dark-num text-sm font-extrabold text-[#c2483d] dark:text-loss">{fmtMoney(r.totalLoss, cur)}</span>
                      </div>
                      <div className="mt-1 h-2 overflow-hidden rounded-full bg-[var(--app-surface-2)]">
                        <div className="h-full rounded-full bg-loss" style={{ width: `${Math.max(6, (r.totalLoss / max) * 100)}%` }} />
                      </div>
                      <p className="text-[11px] faint">{r.count} trade</p>
                    </div>
                  </li>
                )
              })}
            </ol>
          )}

          <h3 className="mt-6 text-sm font-extrabold">Trade bermasalah terakhir</h3>
          {ev.mistakeTrades.length === 0 ? (
            <p className="mt-2 text-sm muted">Tidak ada LOSS bertag.</p>
          ) : (
            <ul className="mt-2 divide-y divide-[var(--app-border)]">
              {ev.mistakeTrades
                .slice()
                .reverse()
                .slice(0, 5)
                .map((t) => (
                  <li key={t.id} className="flex items-center justify-between gap-2 py-2.5 text-sm">
                    <div>
                      <p className="font-bold">
                        {t.pair} <span className="text-xs font-semibold faint">{t.direction} · {t.lot} lot</span>
                      </p>
                      <p className="text-[11px] faint">{t.closed_at ? formatWib(t.closed_at) : ''} · {t.tags.map((x) => x.name).join(', ')}</p>
                    </div>
                    <span className="dark-num font-extrabold text-[#c2483d] dark:text-loss">{fmtMoney(t.net_profit, curOf(t.account_id), true)}</span>
                  </li>
                ))}
            </ul>
          )}
        </section>

        <div className="space-y-5">
          {/* Post-mortem akun MC */}
          <section className="card p-5">
            <h2 className="text-sm font-extrabold">Post-mortem akun MC</h2>
            <p className="text-xs faint">Akun yang ditandai BLOWN MC tetap bisa diisi post-mortem.</p>
            {blownAccounts.length === 0 ? (
              <p className="mt-3 text-sm muted">Tidak ada akun MC. Syukurlah.</p>
            ) : (
              <ul className="mt-3 space-y-2">
                {blownAccounts.map((a) => {
                  const list = (postmortems.data ?? []).filter((p) => p.account_id === a.id)
                  return (
                    <li key={a.id} className="rounded-xl border border-[var(--app-border)] p-3">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <p className="text-sm font-bold">{a.name}</p>
                          <p className="text-[11px] faint">{list.length} post-mortem</p>
                        </div>
                        <button type="button" className="btn-ghost !px-2.5 !py-1.5 text-xs" onClick={() => setPmFor(a)}>
                          <Plus className="size-3.5" aria-hidden /> Tulis
                        </button>
                      </div>
                      {list.length > 0 && (
                        <ul className="mt-2 space-y-1.5">
                          {list.map((p) => (
                            <li key={p.id} className="flex items-start justify-between gap-2 rounded-lg bg-[var(--app-surface-2)] px-2.5 py-2">
                              <div className="min-w-0">
                                <p className="truncate text-xs font-bold">{p.title || 'Post-mortem'}</p>
                                <p className="line-clamp-2 text-[11px] muted">{p.content}</p>
                                {p.lessons && <p className="mt-1 text-[11px] font-semibold text-shell">Pelajaran: {p.lessons}</p>}
                                <p className="mt-0.5 text-[10px] faint">{formatWib(p.created_at)}</p>
                              </div>
                              <button type="button" className="faint hover:text-loss" aria-label="Hapus post-mortem" onClick={() => setDeletingPm(p.id)}>
                                <Trash2 className="size-3.5" aria-hidden />
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </li>
                  )
                })}
              </ul>
            )}
          </section>

          {/* Checklist rules */}
          <section className="card p-5">
            <h2 className="text-sm font-extrabold">Aturan checklist</h2>
            <p className="text-xs faint">Ditampilkan di form Input Trade sebelum entry.</p>
            <ul className="mt-3 space-y-1.5">
              {(rules.data ?? []).map((r) => (
                <li key={r.id} className="flex items-center justify-between gap-2 rounded-xl bg-[var(--app-surface-2)] px-3 py-2 text-sm">
                  <span className="flex items-center gap-2">
                    <ListChecks className="size-3.5 text-shell" aria-hidden />
                    {r.label}
                  </span>
                  <button
                    type="button"
                    className="faint hover:text-loss"
                    aria-label={`Hapus aturan ${r.label}`}
                    onClick={async () => {
                      try {
                        await deleteChecklistRule(r.id)
                        void rules.reload()
                      } catch (e) {
                        setError(e instanceof Error ? e.message : 'Gagal menghapus aturan')
                      }
                    }}
                  >
                    <Trash2 className="size-3.5" aria-hidden />
                  </button>
                </li>
              ))}
              {(rules.data ?? []).length === 0 && <li className="text-sm muted">Belum ada aturan.</li>}
            </ul>
            <div className="mt-3 flex gap-2">
              <input className="app-input" placeholder="Aturan baru…" value={newRule} onChange={(e) => setNewRule(e.target.value)} />
              <button
                type="button"
                className="btn-primary shrink-0"
                disabled={ruleBusy || !newRule.trim()}
                onClick={async () => {
                  setRuleBusy(true)
                  try {
                    await createChecklistRule(newRule.trim())
                    setNewRule('')
                    void rules.reload()
                  } catch (e) {
                    setError(e instanceof Error ? e.message : 'Gagal menambah aturan')
                  } finally {
                    setRuleBusy(false)
                  }
                }}
              >
                {ruleBusy ? <Spinner className="size-4" /> : <Plus className="size-4" aria-hidden />}
              </button>
            </div>
          </section>

          {error && <p className="rounded-xl bg-loss/20 px-3 py-2 text-xs font-semibold text-plum dark:text-loss">{error}</p>}
        </div>
      </div>

      <div className="mt-5 flex flex-wrap gap-2 text-xs muted">
        <Chip tone="win"><Target className="size-3" aria-hidden /> Valid Loss</Chip> tanpa tag pelanggaran
        <Chip tone="danger"><Ban className="size-3" aria-hidden /> Mistake Loss</Chip> LOSS dengan minimal satu tag
        <Chip tone="be"><OutcomeBadge outcome="BE" /></Chip> net = 0
      </div>

      {pmFor && (
        <PostmortemForm
          account={pmFor}
          onClose={() => setPmFor(null)}
          onSaved={() => {
            setPmFor(null)
            void postmortems.reload()
          }}
        />
      )}

      <ConfirmDialog
        open={!!deletingPm}
        title="Hapus post-mortem?"
        message="Catatan ini akan dihapus permanen."
        onCancel={() => setDeletingPm(null)}
        onConfirm={async () => {
          if (!deletingPm) return
          try {
            await deletePostmortem(deletingPm)
            setDeletingPm(null)
            void postmortems.reload()
          } catch (e) {
            setError(e instanceof Error ? e.message : 'Gagal menghapus')
          }
        }}
      />
    </>
  )
}

function PostmortemForm({ account, onClose, onSaved }: { account: TradingAccount; onClose: () => void; onSaved: () => void }) {
  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')
  const [lessons, setLessons] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  return (
    <Modal open onClose={onClose} title={`Post-mortem · ${account.name}`}>
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault()
          if (!content.trim()) return setError('Isi post-mortem wajib diisi')
          setBusy(true)
          try {
            await addPostmortem({
              account_id: account.id,
              trade_id: null,
              title: title.trim() || null,
              content: content.trim(),
              lessons: lessons.trim() || null,
            })
            onSaved()
          } catch (err) {
            setError(err instanceof Error ? err.message : 'Gagal menyimpan')
          } finally {
            setBusy(false)
          }
        }}
      >
        <Field label="Judul (opsional)" htmlFor="pm-title">
          <input id="pm-title" className="app-input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Kenapa akun ini MC?" />
        </Field>
        <Field label="Apa yang terjadi" htmlFor="pm-content">
          <textarea id="pm-content" className="app-input min-h-28" required value={content} onChange={(e) => setContent(e.target.value)} placeholder="Pemicu MC, pelanggaran, kondisi pasar, emosi…" />
        </Field>
        <Field label="Pelajaran" htmlFor="pm-lessons">
          <textarea id="pm-lessons" className="app-input min-h-16" value={lessons} onChange={(e) => setLessons(e.target.value)} placeholder="Satu pelajaran konkret yang akan kamu terapkan." />
        </Field>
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
