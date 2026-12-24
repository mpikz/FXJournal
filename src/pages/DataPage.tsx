import { useRef, useState } from 'react'
import { Download, FileJson, FileSpreadsheet, Upload } from 'lucide-react'
import { listAccounts, listTradesWithTags, listTags } from '../lib/api'
import { displayCurrency, fmtMoney, wibDateKey } from '../lib/calc'
import { useAsync } from '../lib/useAsync'
import {
  CSV_HEADERS,
  downloadFile,
  importRows,
  parseImportRows,
  tradesToCsv,
  tradesToJson,
  type ParsedRow,
} from '../lib/transfer'
import { Chip, DateTimePicker, ErrorState, Field, LoadingState, Modal, PageHeader, Select, Spinner } from '../components/ui'

// Tanggal kalender WIB (YYYY-MM-DD) supaya filter tanggal sama dengan tanggal yang tampil di jurnal.
function wibToday(offsetDays = 0) {
  return wibDateKey(new Date(Date.now() + offsetDays * 86400000))
}

export function DataPage() {
  const trades = useAsync(() => listTradesWithTags(), [])
  const accounts = useAsync(() => listAccounts(), [])
  const tags = useAsync(() => listTags(), [])

  const [accountId, setAccountId] = useState('all')
  const [from, setFrom] = useState(() => wibToday(-30))
  const [to, setTo] = useState(() => wibToday())
  const [error, setError] = useState<string | null>(null)

  const importRef = useRef<HTMLInputElement>(null)
  const [preview, setPreview] = useState<{ name: string; text: string; rows: ParsedRow[] } | null>(null)
  const [importBusy, setImportBusy] = useState(false)
  const [importResult, setImportResult] = useState<string | null>(null)

  const loading = trades.loading || accounts.loading
  if (loading) return <LoadingState />
  if (trades.error || accounts.error) {
    return (
      <ErrorState
        message={trades.error ?? accounts.error ?? ''}
        onRetry={() => {
          void trades.reload()
          void accounts.reload()
        }}
      />
    )
  }

  const tagsByTrade = new Map((trades.data ?? []).map((t) => [t.id, t.tags.map((x) => x.name)]))

  const filtered = (trades.data ?? []).filter((t) => {
    if (accountId !== 'all' && t.account_id !== accountId) return false
    const d = wibDateKey(t.closed_at ?? t.opened_at)
    return d >= from && d <= to
  })

  function exportAs(kind: 'csv' | 'json') {
    setError(null)
    if (filtered.length === 0) {
      setError('Tidak ada trade pada filter ini.')
      return
    }
    const stamp = wibToday()
    if (kind === 'csv') {
      downloadFile(`fxjournal-trades-${stamp}.csv`, tradesToCsv(filtered, accounts.data ?? [], tagsByTrade), 'text/csv;charset=utf-8')
    } else {
      downloadFile(`fxjournal-trades-${stamp}.json`, tradesToJson(filtered, accounts.data ?? [], tagsByTrade), 'application/json')
    }
  }

  async function onFile(file: File) {
    setError(null)
    setImportResult(null)
    const text = await file.text()
    if (file.name.endsWith('.json')) {
      setError('Import memakai CSV (header sama dengan hasil Export CSV). JSON hanya untuk backup/export.')
      return
    }
    const rows = parseImportRows(text, trades.data ?? [], accounts.data ?? [])
    if (rows.length === 0) {
      setError('File kosong atau header tidak dikenali. Gunakan file hasil Export CSV.')
      return
    }
    setPreview({ name: file.name, text, rows })
  }

  const okRows = preview?.rows.filter((r) => !r.error && !r.duplicate) ?? []

  return (
    <>
      <PageHeader title="Export / Import Data" subtitle="Backup trade ke CSV/JSON, pulihkan dari CSV dengan pratinjau." />

      <div className="grid gap-5 lg:grid-cols-2">
        <section className="card p-5 md:p-6">
          <h2 className="flex items-center gap-2 text-sm font-extrabold">
            <Download className="size-4" aria-hidden /> Export
          </h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            <Field label="Akun" htmlFor="ex-acc">
              <Select
                id="ex-acc"
                value={accountId}
                onChange={setAccountId}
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
            </Field>
            <Field label="Dari tanggal" htmlFor="ex-from">
              <DateTimePicker id="ex-from" value={from} onChange={setFrom} withTime={false} />
            </Field>
            <Field label="Sampai" htmlFor="ex-to">
              <DateTimePicker id="ex-to" value={to} onChange={setTo} withTime={false} />
            </Field>
          </div>
          <p className="mt-3 text-xs muted">
            {filtered.length} trade · net {fmtMoney(filtered.reduce((s, t) => s + t.net_profit, 0), displayCurrency((accounts.data ?? []).filter((a) => accountId === 'all' || a.id === accountId)), true)}
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" className="btn-primary" onClick={() => exportAs('csv')}>
              <FileSpreadsheet className="size-4" aria-hidden /> Export CSV
            </button>
            <button type="button" className="btn-ghost" onClick={() => exportAs('json')}>
              <FileJson className="size-4" aria-hidden /> Export JSON
            </button>
          </div>
        </section>

        <section className="card p-5 md:p-6">
          <h2 className="flex items-center gap-2 text-sm font-extrabold">
            <Upload className="size-4" aria-hidden /> Import CSV
          </h2>
          <p className="mt-1 text-xs muted">
            Pakai file hasil Export CSV dari aplikasi ini. Baris ganda (akun + waktu buka + pair + arah + lot + entry sama)
            otomatis dilewati.
          </p>
          <input
            ref={importRef}
            type="file"
            accept=".csv,text/csv"
            className="sr-only"
            aria-label="Pilih file CSV"
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) void onFile(f)
              e.target.value = ''
            }}
          />
          <button type="button" className="btn-primary mt-4" onClick={() => importRef.current?.click()}>
            <Upload className="size-4" aria-hidden /> Pilih file CSV
          </button>
          <p className="mt-3 text-[11px] faint">Header yang didukung: {CSV_HEADERS.join(', ')}</p>
          {importResult && (
            <p className="mt-3 rounded-xl bg-lime/40 px-3 py-2 text-xs font-semibold text-plum">{importResult}</p>
          )}
        </section>
      </div>

      {error && (
        <p className="mt-4 rounded-xl bg-loss/20 px-3 py-2 text-xs font-semibold text-plum dark:text-loss" role="alert">
          {error}
        </p>
      )}

      {preview && (
        <Modal open onClose={() => setPreview(null)} title={`Pratinjau import · ${preview.name}`} wide>
          <div className="mb-3 flex flex-wrap gap-2 text-xs">
            <Chip tone="win">{okRows.length} siap diimport</Chip>
            <Chip tone="be">{preview.rows.filter((r) => r.duplicate).length} duplikat</Chip>
            <Chip tone="loss">{preview.rows.filter((r) => r.error).length} error</Chip>
          </div>
          <div className="max-h-72 overflow-auto rounded-xl border border-[var(--app-border)]">
            <table className="w-full min-w-[640px] text-left text-xs">
              <thead className="sticky top-0 bg-[var(--app-surface-2)] text-[10px] uppercase faint">
                <tr>
                  <th className="px-2 py-2">Baris</th>
                  <th className="px-2 py-2">Pair</th>
                  <th className="px-2 py-2">Arah</th>
                  <th className="px-2 py-2 text-right">Lot</th>
                  <th className="px-2 py-2">Akun</th>
                  <th className="px-2 py-2">Status</th>
                </tr>
              </thead>
              <tbody>
                {preview.rows.map((r) => (
                  <tr key={r.line} className="border-t border-[var(--app-border)]">
                    <td className="px-2 py-1.5 faint">{r.line}</td>
                    <td className="px-2 py-1.5 font-bold">{r.pair || '—'}</td>
                    <td className="px-2 py-1.5">{r.direction}</td>
                    <td className="dark-num px-2 py-1.5 text-right">{r.lot}</td>
                    <td className="px-2 py-1.5">{r.account_name || '—'}</td>
                    <td className="px-2 py-1.5">
                      {r.error ? (
                        <span className="font-semibold text-[#c2483d] dark:text-loss">{r.error}</span>
                      ) : r.duplicate ? (
                        <span className="muted">duplikat, dilewati</span>
                      ) : (
                        <span className="font-semibold text-[#5f7a12] dark:text-lime">siap</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" className="btn-ghost" onClick={() => setPreview(null)} disabled={importBusy}>
              Batal
            </button>
            <button
              type="button"
              className="btn-primary"
              disabled={importBusy || okRows.length === 0}
              onClick={async () => {
                setImportBusy(true)
                try {
                  const res = await importRows(preview.rows, accounts.data ?? [])
                  setImportResult(`Import selesai: ${res.imported} trade masuk, ${res.skipped} dilewati.`)
                  setPreview(null)
                  void trades.reload()
                } catch (e) {
                  setError(e instanceof Error ? e.message : 'Import gagal')
                } finally {
                  setImportBusy(false)
                }
              }}
            >
              {importBusy ? <Spinner className="size-4" /> : <Upload className="size-4" aria-hidden />}
              Import {okRows.length} trade
            </button>
          </div>
        </Modal>
      )}

      {/* tags dipakai untuk info jumlah tag tersedia */}
      <p className="mt-4 text-[11px] faint">{(tags.data ?? []).length} tag pelanggaran tersedia untuk baris import.</p>
    </>
  )
}
