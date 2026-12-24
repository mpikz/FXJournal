import { supabase } from './supabase'
import type {
  ChecklistRule,
  Postmortem,
  TradingAccount,
  Trade,
  TradeWithTags,
  Transaction,
  ViolationTag,
} from './types'

function unwrap<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message)
  return res.data as T
}

// ---------- akun ----------
export async function listAccounts(): Promise<TradingAccount[]> {
  return unwrap(
    await supabase.from('trading_accounts').select('*').order('created_at', { ascending: true }),
  ) as TradingAccount[]
}

export async function upsertAccount(
  payload: Partial<TradingAccount> & { name: string },
): Promise<TradingAccount> {
  if (payload.id) {
    const { id, ...rest } = payload
    return unwrap(
      await supabase.from('trading_accounts').update(rest).eq('id', id).select().single(),
    ) as TradingAccount
  }
  return unwrap(await supabase.from('trading_accounts').insert(payload).select().single()) as TradingAccount
}

export async function deleteAccount(id: string): Promise<void> {
  const { error } = await supabase.from('trading_accounts').delete().eq('id', id)
  if (error) throw new Error(error.message)
}

// ---------- transaksi ----------
export async function listTransactions(): Promise<Transaction[]> {
  return unwrap(
    await supabase.from('transactions').select('*').order('occurred_at', { ascending: true }),
  ) as Transaction[]
}

export async function addTransaction(t: Omit<Transaction, 'id'>): Promise<Transaction> {
  return unwrap(await supabase.from('transactions').insert(t).select().single()) as Transaction
}

export async function deleteTransaction(id: string): Promise<void> {
  const { error } = await supabase.from('transactions').delete().eq('id', id)
  if (error) throw new Error(error.message)
}

// ---------- trades ----------
export async function listTrades(): Promise<Trade[]> {
  return unwrap(
    await supabase.from('trades').select('*').order('opened_at', { ascending: true }),
  ) as Trade[]
}

export async function getTrade(id: string): Promise<Trade> {
  return unwrap(await supabase.from('trades').select('*').eq('id', id).single()) as Trade
}

export type TradePayload = Omit<
  Trade,
  'id' | 'user_id' | 'net_profit' | 'created_at'
>

export async function createTrade(p: TradePayload): Promise<Trade> {
  return unwrap(await supabase.from('trades').insert(p).select().single()) as Trade
}

export async function updateTrade(id: string, p: Partial<TradePayload>): Promise<Trade> {
  return unwrap(await supabase.from('trades').update(p).eq('id', id).select().single()) as Trade
}

export async function deleteTrade(id: string): Promise<void> {
  const { error } = await supabase.from('trades').delete().eq('id', id)
  if (error) throw new Error(error.message)
}

// ---------- tag ----------
export async function listTags(): Promise<ViolationTag[]> {
  return unwrap(
    await supabase.from('violation_tags').select('*').order('name'),
  ) as ViolationTag[]
}

export async function createTag(name: string): Promise<ViolationTag> {
  return unwrap(
    await supabase.from('violation_tags').insert({ name, severity: 1 }).select().single(),
  ) as ViolationTag
}

export async function tagIdsForTrade(tradeId: string): Promise<string[]> {
  const rows = unwrap(
    await supabase.from('trade_tags').select('tag_id').eq('trade_id', tradeId),
  ) as { tag_id: string }[]
  return rows.map((r) => r.tag_id)
}

export async function setTradeTags(tradeId: string, tagIds: string[]): Promise<void> {
  const { error: delErr } = await supabase.from('trade_tags').delete().eq('trade_id', tradeId)
  if (delErr) throw new Error(delErr.message)
  if (tagIds.length === 0) return
  const { error } = await supabase
    .from('trade_tags')
    .insert(tagIds.map((tag_id) => ({ trade_id: tradeId, tag_id })))
  if (error) throw new Error(error.message)
}

// Muat semua trade + tag-nya untuk halaman jurnal/riwayat/evaluasi.
export async function listTradesWithTags(): Promise<TradeWithTags[]> {
  const [trades, links, tags, checklist] = await Promise.all([
    listTrades(),
    unwrap(await supabase.from('trade_tags').select('trade_id, tag_id')) as {
      trade_id: string
      tag_id: string
    }[],
    listTags(),
    unwrap(await supabase.from('trade_checklist').select('trade_id, checked')) as {
      trade_id: string
      checked: boolean
    }[],
  ])
  const tagById = new Map(tags.map((t) => [t.id, t]))
  const byTrade = new Map<string, { id: string; name: string }[]>()
  for (const l of links) {
    const tag = tagById.get(l.tag_id)
    if (!tag) continue
    const arr = byTrade.get(l.trade_id) ?? []
    arr.push({ id: tag.id, name: tag.name })
    byTrade.set(l.trade_id, arr)
  }
  const checklistByTrade = new Map<string, { checked: number; total: number }>()
  for (const c of checklist) {
    const cur = checklistByTrade.get(c.trade_id) ?? { checked: 0, total: 0 }
    cur.total++
    if (c.checked) cur.checked++
    checklistByTrade.set(c.trade_id, cur)
  }
  return trades.map((t) => {
    const cl = checklistByTrade.get(t.id)
    return {
      ...t,
      tags: byTrade.get(t.id) ?? [],
      checklistChecked: cl?.checked ?? 0,
      checklistTotal: cl?.total ?? 0,
    }
  })
}

// ---------- checklist ----------
export async function listChecklistRules(): Promise<ChecklistRule[]> {
  return unwrap(
    await supabase.from('checklist_rules').select('*').eq('is_active', true).order('position'),
  ) as ChecklistRule[]
}

export async function createChecklistRule(label: string): Promise<ChecklistRule> {
  return unwrap(
    await supabase.from('checklist_rules').insert({ label }).select().single(),
  ) as ChecklistRule
}

export async function deleteChecklistRule(id: string): Promise<void> {
  const { error } = await supabase.from('checklist_rules').delete().eq('id', id)
  if (error) throw new Error(error.message)
}

export async function checklistForTrade(tradeId: string): Promise<{ rule_id: string; checked: boolean }[]> {
  return unwrap(
    await supabase.from('trade_checklist').select('rule_id, checked').eq('trade_id', tradeId),
  ) as { rule_id: string; checked: boolean }[]
}

export async function setTradeChecklist(
  tradeId: string,
  items: { rule_id: string; checked: boolean }[],
): Promise<void> {
  const { error: delErr } = await supabase.from('trade_checklist').delete().eq('trade_id', tradeId)
  if (delErr) throw new Error(delErr.message)
  if (items.length === 0) return
  const { error } = await supabase
    .from('trade_checklist')
    .insert(items.map((i) => ({ trade_id: tradeId, rule_id: i.rule_id, checked: i.checked })))
  if (error) throw new Error(error.message)
}

// ---------- post-mortem ----------
export async function listPostmortems(): Promise<Postmortem[]> {
  return unwrap(
    await supabase.from('postmortems').select('*').order('created_at', { ascending: false }),
  ) as Postmortem[]
}

export async function addPostmortem(p: Omit<Postmortem, 'id' | 'created_at'>): Promise<Postmortem> {
  return unwrap(await supabase.from('postmortems').insert(p).select().single()) as Postmortem
}

export async function deletePostmortem(id: string): Promise<void> {
  const { error } = await supabase.from('postmortems').delete().eq('id', id)
  if (error) throw new Error(error.message)
}
