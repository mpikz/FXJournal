import { describe, expect, it } from 'vitest'
import {
  calcBalance,
  calcPips,
  dashboardStats,
  defaultContractSize,
  defaultPipSize,
  detectRevengeTrading,
  evaluateTrade,
  isMistakeLoss,
  longestLosingStreak,
  maxDrawdown,
  netProfit,
  outcomeOf,
  pipValuePerLot,
  profitFactor,
  rankMistakes,
  safeLot,
  sessionOfWib,
  toWib,
  wibDateKey,
  toUsd,
  fromUsd,
  fmtMoney,
  displayCurrency,
  currencyOf,
} from './calc'

describe('pip size & contract size default', () => {
  it('EURUSD 0.0001 / 100000', () => {
    expect(defaultPipSize('EURUSD')).toBe(0.0001)
    expect(defaultContractSize('EURUSD')).toBe(100000)
  })
  it('USDJPY 0.01', () => expect(defaultPipSize('USDJPY')).toBe(0.01))
  it('XAUUSD 0.1 / 100', () => {
    expect(defaultPipSize('XAUUSD')).toBe(0.1)
    expect(defaultContractSize('XAUUSD')).toBe(100)
  })
})

describe('UJI WAJIB', () => {
  it('EURUSD BUY 1.1000 -> 1.1050 = +50 pips', () => {
    expect(calcPips(1.1, 1.105, 'BUY', 0.0001)).toBeCloseTo(50)
  })
  it('USDJPY SELL 150.00 -> 149.50 = +50 pips', () => {
    expect(calcPips(150, 149.5, 'SELL', 0.01)).toBeCloseTo(50)
  })
  it('SELL dibalik: EURUSD SELL naik harga = minus', () => {
    expect(calcPips(1.1, 1.105, 'SELL', 0.0001)).toBeCloseTo(-50)
  })
  it('Gross 25, swap -0.5, komisi -0.7 = Net 23.80', () => {
    expect(netProfit(25, -0.5, -0.7)).toBeCloseTo(23.8)
  })
  it('Komisi tetap dikurangi absolut walau dikirim positif', () => {
    expect(netProfit(25, -0.5, 0.7)).toBeCloseTo(23.8)
  })
  it('Saldo 1000, risiko 1%, SL 20 pips EURUSD = 0.05 lot', () => {
    // pipValue per lot EURUSD = 0.0001 * 100000 = $10
    const pv = pipValuePerLot({ pair: 'EURUSD', pipSize: 0.0001, contractSize: 100000 })
    expect(pv).toBeCloseTo(10)
    expect(safeLot({ balance: 1000, riskPct: 1, slPips: 20, pipValuePerLot: 10 }).lot).toBe(0.05)
  })
})

describe('nilai pip per lot', () => {
  it('pair quote USD langsung', () => {
    expect(pipValuePerLot({ pair: 'GBPUSD', pipSize: 0.0001, contractSize: 100000 })).toBeCloseTo(10)
  })
  it('XAUUSD 0.1 * 100 = 10', () => {
    expect(pipValuePerLot({ pair: 'XAUUSD', pipSize: 0.1, contractSize: 100 })).toBeCloseTo(10)
  })
  it('USDJPY dibagi harga: 0.01*100000/150', () => {
    const v = pipValuePerLot({ pair: 'USDJPY', pipSize: 0.01, contractSize: 100000, price: 150 })
    expect(v).toBeCloseTo(1000 / 150)
  })
  it('USDJPY tanpa harga -> null', () => {
    expect(pipValuePerLot({ pair: 'USDJPY', pipSize: 0.01, contractSize: 100000 })).toBeNull()
  })
  it('pair silang butuh kurs konversi', () => {
    expect(pipValuePerLot({ pair: 'EURGBP', pipSize: 0.0001, contractSize: 100000 })).toBeNull()
    expect(
      pipValuePerLot({ pair: 'EURGBP', pipSize: 0.0001, contractSize: 100000, conversionRate: 1.27 }),
    ).toBeCloseTo(10 * 1.27)
  })
})

describe('hasil trade', () => {
  it('WIN / LOSS / BE', () => {
    expect(outcomeOf(0.01)).toBe('WIN')
    expect(outcomeOf(-0.01)).toBe('LOSS')
    expect(outcomeOf(0)).toBe('BE')
  })
  it('R-multiple dari SL awal, tanpa SL -> null', () => {
    const withSl = evaluateTrade({
      pair: 'EURUSD', direction: 'BUY', lot: 0.1, entry: 1.1, exit: 1.101, sl: 1.099,
      grossProfit: 10, pipSize: 0.0001, contractSize: 100000,
    })
    expect(withSl.plannedRiskUsd).toBeCloseTo(10) // 10 pips * $1/pip * 0.1 lot
    expect(withSl.rMultiple).toBeCloseTo(1)
    const noSl = evaluateTrade({
      pair: 'EURUSD', direction: 'BUY', lot: 0.1, entry: 1.1, exit: 1.101, sl: null,
      grossProfit: 10, pipSize: 0.0001, contractSize: 100000,
    })
    expect(noSl.rMultiple).toBeNull()
    expect(noSl.warnings).toContain('Tanpa SL')
  })
  it('% dampak terhadap saldo sebelum trade', () => {
    const r = evaluateTrade({
      pair: 'EURUSD', direction: 'BUY', lot: 1, entry: 1.1, exit: 1.101, sl: 1.099,
      grossProfit: 100, pipSize: 0.0001, contractSize: 100000, balanceBefore: 1000,
    })
    expect(r.impactPct).toBeCloseTo(10)
  })
  it('peringatan risiko rencana & kerugian aktual melewati batas', () => {
    const r = evaluateTrade({
      pair: 'EURUSD', direction: 'BUY', lot: 1, entry: 1.1, exit: 1.095, sl: 1.095,
      grossProfit: -500, pipSize: 0.0001, contractSize: 100000,
      balanceBefore: 1000, riskLimitPct: 1,
    })
    expect(r.warnings).toContain('Risiko rencana melewati batas akun')
    expect(r.warnings).toContain('Kerugian aktual melewati batas akun')
  })
})

describe('revenge trading', () => {
  const loss = { closedAt: '2026-01-01T10:00:00Z', net: -100, lot: 0.1 }
  it('<=60 menit dan lot >= 1.5x -> true', () => {
    expect(detectRevengeTrading(loss, { openedAt: '2026-01-01T10:45:00Z', lot: 0.15 })).toBe(true)
  })
  it('lot kurang dari 1.5x -> false', () => {
    expect(detectRevengeTrading(loss, { openedAt: '2026-01-01T10:45:00Z', lot: 0.14 })).toBe(false)
  })
  it('lebih dari 60 menit -> false', () => {
    expect(detectRevengeTrading(loss, { openedAt: '2026-01-01T11:05:00Z', lot: 1 })).toBe(false)
  })
  it('trade sebelumnya WIN -> false', () => {
    expect(detectRevengeTrading({ ...loss, net: 50 }, { openedAt: '2026-01-01T10:30:00Z', lot: 1 })).toBe(false)
  })
  it('tanpa trade sebelumnya -> false', () => {
    expect(detectRevengeTrading(null, { openedAt: '2026-01-01T10:30:00Z', lot: 1 })).toBe(false)
  })
})

describe('saldo & statistik', () => {
  it('saldo = awal + deposit - withdraw + total net', () => {
    expect(calcBalance({ initial: 1000, deposits: 500, withdrawals: 200, nets: [100, -50] })).toBe(1350)
  })
  it('profit factor null tanpa rugi (tampil —)', () => {
    expect(profitFactor([10, 20])).toBeNull()
    expect(profitFactor([30, -10, -20])).toBeCloseTo(1)
  })
  it('losing streak terpanjang', () => {
    expect(longestLosingStreak([1, -1, -2, -3, 4, -5])).toBe(3)
  })
  it('max drawdown dari puncak equity', () => {
    // equity: 1000 -> 1100 -> 900 -> 950; peak 1100, dd 200 = 18.18%
    const dd = maxDrawdown(1000, [100, -200, 50])
    expect(dd.abs).toBeCloseTo(200)
    expect(dd.pct).toBeCloseTo(18.18, 1)
  })
  it('dashboard ringkas', () => {
    const s = dashboardStats({ initial: 1000, deposits: 0, withdrawals: 0, nets: [100, -50], pips: [20, -10], lots: [0.1, 0.2] })
    expect(s.finalBalance).toBe(1050)
    expect(s.netProfit).toBe(50)
    expect(s.netProfitPct).toBe(5)
    expect(s.totalPips).toBe(10)
    expect(s.totalLot).toBeCloseTo(0.3)
    expect(s.winRate).toBe(50)
  })
})

describe('mistake loss', () => {
  it('LOSS dengan tag = mistake, LOSS tanpa tag = valid', () => {
    expect(isMistakeLoss(-10, 1)).toBe(true)
    expect(isMistakeLoss(-10, 0)).toBe(false)
    expect(isMistakeLoss(10, 2)).toBe(false)
  })
  it('ranking kesalahan termahal', () => {
    const r = rankMistakes([
      { net: -50, tags: ['Revenge trading'] },
      { net: -30, tags: ['Revenge trading', 'Overlot'] },
      { net: -20, tags: ['Overlot'] },
      { net: 40, tags: ['Tanpa SL'] },
    ])
    expect(r[0].tag).toBe('Revenge trading')
    expect(r[0].totalLoss).toBe(80)
    expect(r[1].tag).toBe('Overlot')
    expect(r[1].totalLoss).toBe(50)
  })
})

describe('WIB & sesi', () => {
  it('UTC 08:30 -> WIB 15:30', () => {
    expect(toWib('2026-01-01T08:30:00Z').getUTCHours()).toBe(15)
    expect(wibDateKey('2026-01-01T20:00:00Z')).toBe('2026-01-02')
  })
  it('sesi Asia/London/New York dalam WIB', () => {
    expect(sessionOfWib('2026-01-01T01:00:00Z')).toBe('Asia') // 08:00 WIB
    expect(sessionOfWib('2026-01-01T09:00:00Z')).toBe('London') // 16:00 WIB
    expect(sessionOfWib('2026-01-01T16:00:00Z')).toBe('New York') // 23:00 WIB
  })
})

describe('akun cent (USC)', () => {
  it('100 cent = $1, 10.000 cent = $100', () => {
    expect(toUsd(10000, 'USC')).toBe(100)
    expect(toUsd(10000, 'USD')).toBe(10000)
    expect(toUsd(10000, null)).toBe(10000)
  })
  it('balik arah: $100 -> 10.000 cent', () => {
    expect(fromUsd(100, 'USC')).toBe(10000)
    expect(fromUsd(100, 'USD')).toBe(100)
  })
  it('tampilan pakai ¢ untuk cent, $ untuk USD', () => {
    expect(fmtMoney(48.8, 'USC', true)).toContain('¢')
    expect(fmtMoney(48.8, 'USC', true)).toContain('4.880')
    expect(fmtMoney(48.8, 'USD', true)).toContain('$')
  })
  it('agregat campuran tampil USD, semua cent baru USC', () => {
    expect(displayCurrency([{ currency: 'USC' }, { currency: 'USC' }])).toBe('USC')
    expect(displayCurrency([{ currency: 'USC' }, { currency: 'USD' }])).toBe('USD')
    expect(displayCurrency([])).toBe('USD')
  })
  it('currencyOf ambil dari akun, default USD', () => {
    const accs = [{ id: 'a', currency: 'USC' }, { id: 'b', currency: 'USD' }]
    expect(currencyOf(accs, 'a')).toBe('USC')
    expect(currencyOf(accs, 'b')).toBe('USD')
    expect(currencyOf(accs, 'zzz')).toBe('USD')
  })
})
