import { calcBalance, round2 } from './calc'
import type { Trade, TradingAccount, Transaction } from './types'

// Ringkasan saldo satu akun dari data mentah.
export function accountSummary(
  account: TradingAccount,
  trades: Trade[],
  txs: Transaction[],
): { balance: number; deposits: number; withdrawals: number; netProfit: number } {
  const own = txs.filter((t) => t.account_id === account.id)
  const deposits = own.filter((t) => t.kind === 'DEPOSIT').reduce((a, b) => a + b.amount, 0)
  const withdrawals = own.filter((t) => t.kind === 'WITHDRAW').reduce((a, b) => a + b.amount, 0)
  const nets = trades.filter((t) => t.account_id === account.id).map((t) => t.net_profit)
  return {
    balance: calcBalance({ initial: account.initial_balance, deposits, withdrawals, nets }),
    deposits: round2(deposits),
    withdrawals: round2(withdrawals),
    netProfit: round2(nets.reduce((a, b) => a + b, 0)),
  }
}

// Saldo akun sebelum waktu `at`: hanya trade yang sudah tutup dan transaksi yang sudah terjadi.
export function balanceBeforeAt(
  account: TradingAccount,
  trades: Trade[],
  txs: Transaction[],
  at: string | Date | number,
  excludeTradeId?: string,
): number {
  const t = new Date(at).getTime()
  const priorNets = trades
    .filter(
      (x) =>
        x.account_id === account.id &&
        x.id !== excludeTradeId &&
        (x.closed_at ? new Date(x.closed_at).getTime() : new Date(x.opened_at).getTime()) <= t,
    )
    .map((x) => x.net_profit)
  const priorTx = txs.filter((x) => x.account_id === account.id && new Date(x.occurred_at).getTime() <= t)
  const deposits = priorTx.filter((x) => x.kind === 'DEPOSIT').reduce((a, b) => a + b.amount, 0)
  const withdrawals = priorTx.filter((x) => x.kind === 'WITHDRAW').reduce((a, b) => a + b.amount, 0)
  return calcBalance({ initial: account.initial_balance, deposits, withdrawals, nets: priorNets })
}

// Saldo akun sebelum sebuah trade (pakai waktu tutup, atau waktu buka kalau masih terbuka).
export function balanceBeforeTrade(
  account: TradingAccount,
  trades: Trade[],
  txs: Transaction[],
  trade: Trade,
): number {
  const t = trade.closed_at ?? trade.opened_at
  return balanceBeforeAt(account, trades, txs, t, trade.id)
}
