import { describe, expect, it } from 'vitest'
import { accountSummary, balanceBeforeAt, balanceBeforeTrade } from './accounting'
import type { Trade, TradingAccount, Transaction } from './types'

const account: TradingAccount = {
  id: 'acc-1',
  user_id: 'u1',
  name: 'Real XAUUSD',
  kind: 'REAL',
  status: 'ACTIVE',
  currency: 'USD',
  initial_balance: 1000,
  risk_limit_pct: 1,
  contract_size: 100,
  pip_size: 0.1,
  broker: null,
  revenge_window_min: 60,
  revenge_lot_multiplier: 1.5,
  blown_at: null,
  created_at: '2026-01-01T00:00:00Z',
}

function trade(partial: Partial<Trade> & { id: string; opened_at: string }): Trade {
  return {
    user_id: 'u1',
    account_id: 'acc-1',
    pair: 'XAUUSD',
    direction: 'BUY',
    lot: 0.1,
    closed_at: partial.opened_at,
    entry_price: 2000,
    sl_price: null,
    tp_price: null,
    exit_price: 2001,
    gross_profit: 0,
    swap: 0,
    commission: 0,
    net_profit: 0,
    notes: null,
    contract_size: 100,
    pip_size: 0.1,
    risk_limit_pct: 1,
    created_at: partial.opened_at,
    ...partial,
  }
}

const t1 = trade({ id: 't1', opened_at: '2026-01-02T07:30:00Z', closed_at: '2026-01-02T08:00:00Z', net_profit: 100 })
const t2 = trade({ id: 't2', opened_at: '2026-01-02T09:30:00Z', closed_at: '2026-01-02T10:00:00Z', net_profit: -50 })
// Masih terbuka: net_profit 0, tidak boleh dianggap sudah menutup posisi.
const t3 = trade({ id: 't3', opened_at: '2026-01-02T11:00:00Z', closed_at: null, net_profit: 0 })
// Trade akun lain tidak boleh ikut terhitung.
const other = trade({ id: 'tx', account_id: 'acc-2', opened_at: '2026-01-02T07:00:00Z', closed_at: '2026-01-02T07:15:00Z', net_profit: 500 })

const txs: Transaction[] = [
  { id: 'd1', account_id: 'acc-1', kind: 'DEPOSIT', amount: 200, occurred_at: '2026-01-02T07:00:00Z', note: null },
  { id: 'w1', account_id: 'acc-1', kind: 'WITHDRAW', amount: 50, occurred_at: '2026-01-02T09:00:00Z', note: null },
  { id: 'd2', account_id: 'acc-1', kind: 'DEPOSIT', amount: 999, occurred_at: '2026-01-02T12:00:00Z', note: null },
]

const trades = [t1, t2, t3, other]

describe('saldo sebelum waktu tertentu', () => {
  it('hanya menghitung trade tutup & transaksi sebelum waktu tersebut', () => {
    expect(balanceBeforeAt(account, trades, txs, '2026-01-02T08:30:00Z')).toBe(1300)
    expect(balanceBeforeAt(account, trades, txs, '2026-01-02T10:00:00Z')).toBe(1200)
  })

  it('bisa mengecualikan trade yang sedang dihitung', () => {
    expect(balanceBeforeAt(account, trades, txs, '2026-01-02T10:00:00Z', 't1')).toBe(1100)
  })

  it('trade baru tidak terpengaruh trade yang tutup belakangan', () => {
    // Trade baru dibuka 07:45: hanya deposit 07:00 yang sudah terjadi (t1 tutup 08:00).
    expect(balanceBeforeAt(account, trades, txs, '2026-01-02T07:45:00Z')).toBe(1200)
  })
})

describe('saldo sebelum trade', () => {
  it('memakai waktu tutup dan mengecualikan trade itu sendiri', () => {
    expect(balanceBeforeTrade(account, trades, txs, t2)).toBe(1250)
  })

  it('trade terbuka memakai waktu buka', () => {
    expect(balanceBeforeTrade(account, trades, txs, t3)).toBe(1200)
  })
})

describe('ringkasan akun', () => {
  it('saldo = awal + deposit - withdraw + total net', () => {
    const s = accountSummary(account, trades, txs)
    expect(s.balance).toBe(1000 + 200 + 999 - 50 + 100 - 50)
    expect(s.netProfit).toBe(50)
  })
})
