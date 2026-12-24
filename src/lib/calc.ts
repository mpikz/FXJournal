// FXJournal · semua aturan hitung dari spesifikasi, murni tanpa React.
// Semua angka uang dalam USD. Jarak harga dalam unit harga pair.

export type Direction = 'BUY' | 'SELL'
export type Outcome = 'WIN' | 'LOSS' | 'BE'

// ---------- pip & contract size ----------

export function defaultPipSize(pair: string): number {
  const p = pair.toUpperCase()
  if (p.startsWith('XAU') || p.startsWith('XAG')) return 0.1
  if (p.endsWith('JPY')) return 0.01
  return 0.0001
}

export function defaultContractSize(pair: string): number {
  const p = pair.toUpperCase()
  if (p.startsWith('XAU') || p.startsWith('XAG')) return 100
  return 100000
}

export function quoteCurrency(pair: string): string {
  return pair.toUpperCase().slice(3)
}

// ---------- pips ----------

export function calcPips(entry: number, exit: number, direction: Direction, pipSize: number): number {
  const raw = (exit - entry) / pipSize
  return direction === 'SELL' ? -raw : raw
}

// ---------- nilai pip per lot (USD) ----------
// pipValue = pipSize * contractSize (dalam mata uang quote), lalu dikonversi ke USD:
// - quote USD (EURUSD, XAUUSD): langsung.
// - USDxxx (USDJPY): dibagi harga.
// - pair silang (EURGBP): butuh kurs konversi quote->USD.
export function pipValuePerLot(params: {
  pair: string
  pipSize: number
  contractSize: number
  price?: number | null
  conversionRate?: number | null
}): number | null {
  const quote = quoteCurrency(params.pair)
  const base = params.pipSize * params.contractSize
  if (quote === 'USD') return base
  if (params.pair.toUpperCase().startsWith('USD')) {
    if (!params.price || params.price <= 0) return null
    return base / params.price
  }
  if (params.conversionRate == null || params.conversionRate <= 0) return null
  return base * params.conversionRate
}

// Gross dari harga, dipakai live-preview di form (input MT5 bisa menimpa).
export function grossFromPrices(params: {
  entry: number
  exit: number
  direction: Direction
  lot: number
  pipSize: number
  pipValuePerLot: number
}): { pips: number; gross: number } {
  const pips = calcPips(params.entry, params.exit, params.direction, params.pipSize)
  return { pips, gross: pips * params.pipValuePerLot * params.lot }
}

// ---------- net & evaluasi trade ----------

export function netProfit(gross: number, swap = 0, commission = 0): number {
  return round2(gross + swap - Math.abs(commission))
}

export function outcomeOf(net: number): Outcome {
  if (net > 0) return 'WIN'
  if (net < 0) return 'LOSS'
  return 'BE'
}

export interface TradeEvalInput {
  pair: string
  direction: Direction
  lot: number
  entry: number
  exit: number | null
  sl?: number | null
  grossProfit: number
  swap?: number
  commission?: number
  pipSize: number
  contractSize: number
  priceForConversion?: number | null
  conversionRate?: number | null
  balanceBefore?: number | null
  riskLimitPct?: number | null
}

export interface TradeEval {
  pips: number | null
  pipValuePerLot: number | null
  net: number
  outcome: Outcome
  rMultiple: number | null
  impactPct: number | null
  plannedRiskUsd: number | null
  actualLossUsd: number
  warnings: string[]
}

export function evaluateTrade(input: TradeEvalInput): TradeEval {
  const swap = input.swap ?? 0
  const commission = input.commission ?? 0
  const net = netProfit(input.grossProfit, swap, commission)
  const pips =
    input.exit != null ? calcPips(input.entry, input.exit, input.direction, input.pipSize) : null
  const pipVal = pipValuePerLot({
    pair: input.pair,
    pipSize: input.pipSize,
    contractSize: input.contractSize,
    price: input.priceForConversion ?? input.exit,
    conversionRate: input.conversionRate,
  })

  // Risiko awal dari SL awal.
  let plannedRiskUsd: number | null = null
  if (input.sl != null && input.sl > 0) {
    const slPips = Math.abs(input.entry - input.sl) / input.pipSize
    if (pipVal != null) plannedRiskUsd = slPips * pipVal * input.lot
  }
  const rMultiple =
    plannedRiskUsd != null && plannedRiskUsd > 0 ? round2(net / plannedRiskUsd) : null
  const impactPct =
    input.balanceBefore != null && input.balanceBefore > 0
      ? round2((net / input.balanceBefore) * 100)
      : null

  const warnings: string[] = []
  if (input.sl == null || input.sl <= 0) warnings.push('Tanpa SL')
  if (
    input.balanceBefore != null &&
    input.riskLimitPct != null &&
    input.balanceBefore > 0
  ) {
    const limitUsd = (input.balanceBefore * input.riskLimitPct) / 100
    if (plannedRiskUsd != null && plannedRiskUsd > limitUsd) warnings.push('Risiko rencana melewati batas akun')
    if (net < 0 && Math.abs(net) > limitUsd) warnings.push('Kerugian aktual melewati batas akun')
  }

  return {
    pips,
    pipValuePerLot: pipVal,
    net,
    outcome: outcomeOf(net),
    rMultiple,
    impactPct,
    plannedRiskUsd,
    actualLossUsd: net < 0 ? Math.abs(net) : 0,
    warnings,
  }
}

// ---------- revenge trading ----------
// Trade baru dibuka maksimal `windowMinutes` setelah LOSS sebelumnya,
// dengan lot minimal `lotMultiplier` x lot trade yang loss itu.
export function detectRevengeTrading(
  previous: { closedAt: string | Date; net: number; lot: number } | null | undefined,
  current: { openedAt: string | Date; lot: number },
  opts: { windowMinutes?: number; lotMultiplier?: number } = {},
): boolean {
  if (!previous || previous.net >= 0) return false
  const windowMin = opts.windowMinutes ?? 60
  const mult = opts.lotMultiplier ?? 1.5
  const gapMin = (new Date(current.openedAt).getTime() - new Date(previous.closedAt).getTime()) / 60000
  if (gapMin < 0 || gapMin > windowMin) return false
  // epsilon: 0.1 * 1.5 = 0.15000000000000002 di float
  return current.lot + 1e-9 >= previous.lot * mult
}

// ---------- saldo, equity, drawdown ----------

export function calcBalance(params: {
  initial: number
  deposits: number
  withdrawals: number
  nets: number[]
}): number {
  const totalNet = params.nets.reduce((a, b) => a + b, 0)
  return round2(params.initial + params.deposits - params.withdrawals + totalNet)
}

export function equityCurve(initial: number, nets: number[]): number[] {
  const out: number[] = [round2(initial)]
  let bal = initial
  for (const n of nets) {
    bal = round2(bal + n)
    out.push(bal)
  }
  return out
}

// Max drawdown absolut & persen dari puncak equity. Deposit/withdraw tidak ikut.
export function maxDrawdown(initial: number, nets: number[]): { abs: number; pct: number } {
  const curve = equityCurve(initial, nets)
  let peak = curve[0]
  let maxAbs = 0
  let maxPct = 0
  for (const v of curve) {
    if (v > peak) peak = v
    const abs = peak - v
    if (abs > maxAbs) maxAbs = abs
    if (peak > 0) maxPct = Math.max(maxPct, (abs / peak) * 100)
  }
  return { abs: round2(maxAbs), pct: round2(maxPct) }
}

// ---------- statistik ----------

export function profitFactor(nets: number[]): number | null {
  const gains = nets.filter((n) => n > 0).reduce((a, b) => a + b, 0)
  const losses = Math.abs(nets.filter((n) => n < 0).reduce((a, b) => a + b, 0))
  if (losses === 0) return null // tampil "—"
  return round2(gains / losses)
}

export function winRate(nets: number[]): number {
  if (nets.length === 0) return 0
  return round2((nets.filter((n) => n > 0).length / nets.length) * 100)
}

export function longestLosingStreak(nets: number[]): number {
  let cur = 0
  let max = 0
  for (const n of nets) {
    if (n < 0) {
      cur++
      max = Math.max(max, cur)
    } else cur = 0
  }
  return max
}

export interface DashboardStats {
  finalBalance: number
  netProfit: number
  netProfitPct: number
  totalPips: number
  totalLot: number
  winRate: number
  profitFactor: number | null
  maxDrawdown: { abs: number; pct: number }
  trades: number
}

export function dashboardStats(params: {
  initial: number
  deposits: number
  withdrawals: number
  nets: number[]
  pips?: number[]
  lots?: number[]
}): DashboardStats {
  const finalBalance = calcBalance(params)
  const netProfit = round2(params.nets.reduce((a, b) => a + b, 0))
  const totalPips = round2((params.pips ?? []).reduce((a, b) => a + b, 0))
  const totalLot = round2((params.lots ?? []).reduce((a, b) => a + b, 0))
  return {
    finalBalance,
    netProfit,
    netProfitPct: params.initial > 0 ? round2((netProfit / params.initial) * 100) : 0,
    totalPips,
    totalLot,
    winRate: winRate(params.nets),
    profitFactor: profitFactor(params.nets),
    maxDrawdown: maxDrawdown(params.initial, params.nets),
    trades: params.nets.length,
  }
}

// ---------- lot aman ----------

export function safeLot(params: {
  balance: number
  riskPct: number
  slPips: number
  pipValuePerLot: number
}): { lot: number; warning: string | null } {
  const { balance, riskPct, slPips, pipValuePerLot: pv } = params
  if (slPips <= 0 || pv <= 0 || balance <= 0) {
    return { lot: 0, warning: 'Isi saldo, SL (pips) dan nilai pip lebih dari 0' }
  }
  const raw = (balance * (riskPct / 100)) / (slPips * pv)
  const lot = Math.floor(raw / 0.01) * 0.01
  const rounded = round2(lot)
  return {
    lot: rounded,
    warning: rounded < 0.01 ? 'Lot aman di bawah 0.01 · kurangi risiko atau SL lebih rapat' : null,
  }
}

// ---------- tag & mistake ----------

export function isMistakeLoss(net: number, tagCount: number): boolean {
  return net < 0 && tagCount > 0
}

export function rankMistakes(
  trades: { net: number; tags: string[] }[],
): { tag: string; totalLoss: number; count: number }[] {
  const map = new Map<string, { tag: string; totalLoss: number; count: number }>()
  for (const t of trades) {
    if (t.net >= 0) continue
    for (const tag of t.tags) {
      const cur = map.get(tag) ?? { tag, totalLoss: 0, count: 0 }
      cur.totalLoss = round2(cur.totalLoss + Math.abs(t.net))
      cur.count++
      map.set(tag, cur)
    }
  }
  return [...map.values()].sort((a, b) => b.totalLoss - a.totalLoss)
}

// ---------- WIB ----------

// Waktu disimpan UTC; tampilkan WIB (UTC+7, tanpa DST).
export function toWib(d: string | Date): Date {
  const date = new Date(d)
  return new Date(date.getTime() + 7 * 3600 * 1000)
}

export function formatWib(d: string | Date): string {
  const w = toWib(d)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${pad(w.getUTCDate())}/${pad(w.getUTCMonth() + 1)}/${w.getUTCFullYear()} ${pad(w.getUTCHours())}:${pad(w.getUTCMinutes())} WIB`
}

export function wibDateKey(d: string | Date): string {
  const w = toWib(d)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${w.getUTCFullYear()}-${pad(w.getUTCMonth() + 1)}-${pad(w.getUTCDate())}`
}

export type Session = 'Asia' | 'London' | 'New York'

// Sesi dalam WIB: Asia 07:00-14:59, London 15:00-21:59, New York 22:00-06:59 (sisa).
export function sessionOfWib(d: string | Date): Session {
  const h = toWib(d).getUTCHours()
  if (h >= 7 && h < 15) return 'Asia'
  if (h >= 15 && h < 22) return 'London'
  return 'New York'
}

// ---------- format ----------

// Akun cent: statement broker memakai sen ('USC', 1 USD = 100 cent).
// Semua uang dihitung & disimpan dalam USD; konversi hanya di input dan tampilan.
export const CENT_CURRENCY = 'USC'
export const CENT_FACTOR = 100

export function isCent(currency?: string | null): boolean {
  return currency === CENT_CURRENCY
}

// Angka dari user/broker (mata uang akun) -> USD untuk disimpan.
export function toUsd(amount: number, currency?: string | null): number {
  return isCent(currency) ? round2(amount / CENT_FACTOR) : amount
}

// USD -> mata uang akun untuk ditampilkan / diedit.
export function fromUsd(usd: number, currency?: string | null): number {
  return isCent(currency) ? round2(usd * CENT_FACTOR) : usd
}

// Mata uang tampilan untuk agregat: cent hanya kalau SEMUA akun cent.
// ponytail: agregat campuran (cent + USD) tampil USD.
export function displayCurrency(accounts: { currency?: string | null }[]): string {
  return accounts.length > 0 && accounts.every((a) => isCent(a.currency)) ? CENT_CURRENCY : 'USD'
}

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100
}

export function fmtUsd(n: number, signed = false): string {
  const abs = Math.abs(n).toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  const sign = n < 0 ? '−' : signed && n > 0 ? '+' : ''
  return `${sign}$${abs}`
}

// Format nilai USD internal ke mata uang akun: $ untuk USD, ¢ untuk akun cent.
export function fmtMoney(usd: number, currency?: string | null, signed = false): string {
  if (!isCent(currency)) return fmtUsd(usd, signed)
  const v = fromUsd(usd, currency)
  const abs = Math.abs(v).toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  const sign = v < 0 ? '−' : signed && v > 0 ? '+' : ''
  return `${sign}${abs}¢`
}

export function currencyOf(
  accounts: { id: string; currency?: string | null }[],
  accountId?: string | null,
): string {
  return accounts.find((a) => a.id === accountId)?.currency ?? 'USD'
}

export function fmtNum(n: number, digits = 2): string {
  return n.toLocaleString('id-ID', { minimumFractionDigits: digits, maximumFractionDigits: digits })
}
