export type AccountKind = 'DEMO' | 'REAL'
export type AccountStatus = 'ACTIVE' | 'BLOWN_MC'
// 'USD' = akun standard; 'USC' = akun cent (statement broker dalam sen, 1 USD = 100 cent).
export type AccountCurrency = 'USD' | 'USC'
export type Direction = 'BUY' | 'SELL'
export type TxKind = 'DEPOSIT' | 'WITHDRAW'

export interface Profile {
  id: string
  full_name: string | null
  timezone: string
  theme: 'light' | 'dark' | 'system'
}

export interface TradingAccount {
  id: string
  user_id: string
  name: string
  kind: AccountKind
  status: AccountStatus
  currency: AccountCurrency
  initial_balance: number
  risk_limit_pct: number
  contract_size: number
  pip_size: number
  broker: string | null
  revenge_window_min: number
  revenge_lot_multiplier: number
  blown_at: string | null
  created_at: string
}

export interface Trade {
  id: string
  user_id: string
  account_id: string
  pair: string
  direction: Direction
  lot: number
  opened_at: string
  closed_at: string | null
  entry_price: number
  sl_price: number | null
  tp_price: number | null
  exit_price: number | null
  gross_profit: number
  swap: number
  commission: number
  net_profit: number
  notes: string | null
  contract_size: number
  pip_size: number
  risk_limit_pct: number
  created_at: string
}

export interface Transaction {
  id: string
  account_id: string
  kind: TxKind
  amount: number
  occurred_at: string
  note: string | null
}

export interface ViolationTag {
  id: string
  user_id: string
  name: string
  severity: number
  is_default: boolean
}

export interface ChecklistRule {
  id: string
  user_id: string
  account_id: string | null
  label: string
  position: number
  is_active: boolean
}

export interface Postmortem {
  id: string
  account_id: string
  trade_id: string | null
  title: string | null
  content: string
  lessons: string | null
  created_at: string
}

// Trade + tag + checklist yang sudah dicek, untuk tampilan jurnal/riwayat.
export interface TradeWithTags extends Trade {
  tags: { id: string; name: string }[]
  checklistChecked: number
  checklistTotal: number
}
