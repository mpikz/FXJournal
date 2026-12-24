import { createTrade, listTags, setTradeTags } from './api'
import type { Trade, TradingAccount } from './types'

export const CSV_HEADERS = [
  'opened_at',
  'closed_at',
  'pair',
  'direction',
  'lot',
  'entry_price',
  'sl_price',
  'tp_price',
  'exit_price',
  'gross_profit',
  'swap',
  'commission',
  'notes',
  'account_name',
  'tags',
] as const

export function tradesToCsv(trades: Trade[], accounts: TradingAccount[], tagsByTrade: Map<string, string[]>): string {
  const accName = new Map(accounts.map((a) => [a.id, a.name]))
  const esc = (v: unknown) => {
    const s = v == null ? '' : String(v)
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const lines = [CSV_HEADERS.join(',')]
  for (const t of trades) {
    lines.push(
      [
        t.opened_at,
        t.closed_at,
        t.pair,
        t.direction,
        t.lot,
        t.entry_price,
        t.sl_price,
        t.tp_price,
        t.exit_price,
        t.gross_profit,
        t.swap,
        t.commission,
        t.notes,
        accName.get(t.account_id) ?? '',
        (tagsByTrade.get(t.id) ?? []).join('|'),
      ]
        .map(esc)
        .join(','),
    )
  }
  return lines.join('\r\n')
}

export function tradesToJson(trades: Trade[], accounts: TradingAccount[], tagsByTrade: Map<string, string[]>) {
  const accName = new Map(accounts.map((a) => [a.id, a.name]))
  return JSON.stringify(
    {
      app: 'FXJournal',
      exported_at: new Date().toISOString(),
      count: trades.length,
      trades: trades.map((t) => ({ ...t, account_name: accName.get(t.account_id) ?? null, tags: tagsByTrade.get(t.id) ?? [] })),
    },
    null,
    2,
  )
}

export function downloadFile(name: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  URL.revokeObjectURL(url)
}

// ---------- import ----------

export interface ParsedRow {
  line: number
  opened_at: string | null
  closed_at: string | null
  pair: string
  direction: 'BUY' | 'SELL'
  lot: number
  entry_price: number
  sl_price: number | null
  tp_price: number | null
  exit_price: number | null
  gross_profit: number
  swap: number
  commission: number
  notes: string | null
  account_name: string
  tags: string[]
  duplicate: boolean
  error: string | null
}

// Parser CSV kecil: dukung tanda kutip ganda dan koma di dalamnya.
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let inQuotes = false
  const t = text.replace(/^\uFEFF/, '')
  for (let i = 0; i < t.length; i++) {
    const c = t[i]
    if (inQuotes) {
      if (c === '"') {
        if (t[i + 1] === '"') {
          cell += '"'
          i++
        } else inQuotes = false
      } else cell += c
    } else if (c === '"') inQuotes = true
    else if (c === ',') {
      row.push(cell)
      cell = ''
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && t[i + 1] === '\n') i++
      row.push(cell)
      cell = ''
      if (row.some((x) => x.trim() !== '')) rows.push(row)
      row = []
    } else cell += c
  }
  row.push(cell)
  if (row.some((x) => x.trim() !== '')) rows.push(row)
  return rows
}

export function parseImportRows(text: string, existing: Trade[], accounts: TradingAccount[]): ParsedRow[] {
  const rows = parseCsv(text)
  if (rows.length < 2) return []
  const header = rows[0].map((h) => h.trim().toLowerCase())
  const idx = (k: string) => header.indexOf(k)
  const accByName = new Map(accounts.map((a) => [a.name.toLowerCase(), a]))
  // kunci duplikat: akun + buka + pair + arah + lot + entry
  const key = (r: { account_id?: string; opened_at: string; pair: string; direction: string; lot: number; entry_price: number }) =>
    `${r.account_id ?? ''}|${new Date(r.opened_at).toISOString()}|${r.pair.toUpperCase()}|${r.direction}|${r.lot}|${r.entry_price}`
  const existingKeys = new Set(
    existing.map((t) => key({ account_id: t.account_id, opened_at: t.opened_at, pair: t.pair, direction: t.direction, lot: t.lot, entry_price: t.entry_price })),
  )
  const seen = new Set<string>()
  const parseDate = (v: string): string | null => {
    if (!v) return null
    const t = Date.parse(v)
    return Number.isNaN(t) ? null : new Date(t).toISOString()
  }

  return rows.slice(1).map((cells, i) => {
    const get = (k: string) => {
      const j = idx(k)
      return j >= 0 ? (cells[j] ?? '').trim() : ''
    }
    const n = (k: string) => {
      const v = get(k)
      return v === '' ? null : Number(v)
    }
    const accountName = get('account_name')
    const acc = accByName.get(accountName.toLowerCase())
    const openedRaw = get('opened_at')
    const closedRaw = get('closed_at')
    const openedIso = parseDate(openedRaw)
    const closedIso = parseDate(closedRaw)
    const directionRaw = get('direction').toUpperCase()
    const rowData = {
      line: i + 2,
      opened_at: openedIso,
      closed_at: closedIso,
      pair: (get('pair') || '').toUpperCase(),
      direction: (directionRaw === 'SELL' ? 'SELL' : 'BUY') as 'BUY' | 'SELL',
      lot: n('lot') ?? 0,
      entry_price: n('entry_price') ?? 0,
      sl_price: n('sl_price'),
      tp_price: n('tp_price'),
      exit_price: n('exit_price'),
      gross_profit: n('gross_profit') ?? 0,
      swap: n('swap') ?? 0,
      commission: n('commission') ?? 0,
      notes: get('notes') || null,
      account_name: accountName,
      tags: get('tags').split('|').map((x) => x.trim()).filter(Boolean),
      duplicate: false,
      error: null as string | null,
    }
    // Angka kosong opsional boleh null, tapi kalau diisi harus angka valid (bukan NaN/teks).
    const optionalNumsOk = ['sl_price', 'tp_price', 'exit_price'].every((k) => {
      const v = n(k)
      return v === null || Number.isFinite(v)
    })
    const requiredNumsOk = ['entry_price', 'gross_profit', 'swap', 'commission'].every((k) =>
      Number.isFinite(n(k) ?? 0),
    )
    let error: string | null = null
    if (!openedRaw) error = 'opened_at wajib diisi'
    else if (!openedIso) error = 'opened_at tidak valid'
    else if (closedRaw && !closedIso) error = 'closed_at tidak valid'
    else if (closedIso && openedIso && closedIso < openedIso) error = 'closed_at tidak boleh sebelum opened_at'
    else if (!rowData.pair) error = 'pair kosong'
    else if (directionRaw !== 'BUY' && directionRaw !== 'SELL') error = 'direction harus BUY atau SELL'
    else if (!(rowData.lot > 0)) error = 'lot harus > 0'
    else if (!(rowData.entry_price > 0)) error = 'entry_price harus > 0'
    else if (!requiredNumsOk || !optionalNumsOk) error = 'angka harga/profit tidak valid'
    else if (!acc) error = `akun "${accountName}" tidak ditemukan`
    rowData.error = error
    if (!error && rowData.opened_at) {
      const k = key({ account_id: acc!.id, opened_at: rowData.opened_at, pair: rowData.pair, direction: rowData.direction, lot: rowData.lot, entry_price: rowData.entry_price })
      rowData.duplicate = existingKeys.has(k) || seen.has(k)
      seen.add(k)
    }
    return rowData
  })
}

export async function importRows(rows: ParsedRow[], accounts: TradingAccount[]): Promise<{ imported: number; skipped: number }> {
  const accByName = new Map(accounts.map((a) => [a.name.toLowerCase(), a]))
  const tags = await listTags()
  const tagByName = new Map(tags.map((t) => [t.name.toLowerCase(), t]))
  let imported = 0
  let skipped = 0
  for (const r of rows) {
    if (r.error || r.duplicate || !r.opened_at) {
      skipped++
      continue
    }
    const acc = accByName.get(r.account_name.toLowerCase())!
    try {
      const trade = await createTrade({
        account_id: acc.id,
        pair: r.pair,
        direction: r.direction,
        lot: r.lot,
        opened_at: r.opened_at,
        closed_at: r.closed_at,
        entry_price: r.entry_price,
        sl_price: r.sl_price,
        tp_price: r.tp_price,
        exit_price: r.exit_price,
        gross_profit: r.gross_profit,
        swap: r.swap,
        commission: r.commission,
        notes: r.notes,
        contract_size: acc.contract_size,
        pip_size: acc.pip_size,
        risk_limit_pct: acc.risk_limit_pct,
      } as never)
      const tagIds = r.tags.map((t) => tagByName.get(t.toLowerCase())?.id).filter((x): x is string => Boolean(x))
      if (tagIds.length) await setTradeTags(trade.id, tagIds)
      imported++
    } catch {
      skipped++
    }
  }
  return { imported, skipped }
}
