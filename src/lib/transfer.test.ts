import { describe, expect, it } from 'vitest'
import { parseCsv, parseImportRows, tradesToCsv, tradesToJson } from './transfer'
import type { Trade, TradingAccount } from './types'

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

const trade: Trade = {
  id: 't1',
  user_id: 'u1',
  account_id: 'acc-1',
  pair: 'XAUUSD',
  direction: 'BUY',
  lot: 0.1,
  opened_at: '2026-01-02T08:00:00Z',
  closed_at: '2026-01-02T09:00:00Z',
  entry_price: 2000,
  sl_price: 1995,
  tp_price: 2010,
  exit_price: 2005,
  gross_profit: 50,
  swap: -0.5,
  commission: 0.7,
  net_profit: 48.8,
  notes: 'setup, dengan koma',
  contract_size: 100,
  pip_size: 0.1,
  risk_limit_pct: 1,
  created_at: '2026-01-02T09:00:00Z',
}

describe('CSV export', () => {
  it('escapes koma & kutip dan roundtrip lewat parser', () => {
    const csv = tradesToCsv([trade], [account], new Map([['t1', ['Revenge trading']]]))
    const rows = parseCsv(csv)
    expect(rows[0][0]).toBe('opened_at')
    const notesIdx = rows[0].indexOf('notes')
    expect(rows[1][notesIdx]).toBe('setup, dengan koma')
    const tagsIdx = rows[0].indexOf('tags')
    expect(rows[1][tagsIdx]).toBe('Revenge trading')
  })
  it('JSON export memuat nama akun dan tag', () => {
    const json = JSON.parse(tradesToJson([trade], [account], new Map([['t1', ['Overlot']]])))
    expect(json.count).toBe(1)
    expect(json.trades[0].account_name).toBe('Real XAUUSD')
    expect(json.trades[0].tags).toEqual(['Overlot'])
  })
})

describe('CSV import', () => {
  const header =
    'opened_at,closed_at,pair,direction,lot,entry_price,sl_price,tp_price,exit_price,gross_profit,swap,commission,notes,account_name,tags'
  const okRow = '2026-01-02T08:00:00Z,2026-01-02T09:00:00Z,XAUUSD,BUY,0.1,2000,1995,2010,2005,50,-0.5,0.7,ok,Real XAUUSD,Overlot'

  it('baris valid siap diimport', () => {
    const rows = parseImportRows(`${header}\n${okRow}`, [], [account])
    expect(rows).toHaveLength(1)
    expect(rows[0].error).toBeNull()
    expect(rows[0].duplicate).toBe(false)
    expect(rows[0].tags).toEqual(['Overlot'])
  })
  it('akun tak dikenal -> error', () => {
    const rows = parseImportRows(`${header}\n${okRow.replace('Real XAUUSD', 'Akun Lain')}`, [], [account])
    expect(rows[0].error).toContain('tidak ditemukan')
  })
  it('duplikat dengan data lama dan antar baris file ditandai', () => {
    const rows = parseImportRows(`${header}\n${okRow}\n${okRow}`, [trade], [account])
    expect(rows[0].duplicate).toBe(true)
    expect(rows[1].duplicate).toBe(true)
  })
  it('lot tidak valid -> error', () => {
    const rows = parseImportRows(`${header}\n${okRow.replace(',0.1,', ',0,')}`, [], [account])
    expect(rows[0].error).toContain('lot')
  })
  it('tanggal tidak valid -> error, tidak melempar exception', () => {
    const badOpened = parseImportRows(
      `${header}\n${okRow.replace('2026-01-02T08:00:00Z', 'bukan-tanggal')}`,
      [],
      [account],
    )
    expect(badOpened[0].error).toContain('opened_at')
    const badClosed = parseImportRows(
      `${header}\n${okRow.replace('2026-01-02T09:00:00Z', '2026-99-99')}`,
      [],
      [account],
    )
    expect(badClosed[0].error).toContain('closed_at')
  })
  it('closed_at sebelum opened_at -> error', () => {
    const rows = parseImportRows(
      `${header}\n${okRow.replace('2026-01-02T09:00:00Z', '2026-01-02T07:00:00Z')}`,
      [],
      [account],
    )
    expect(rows[0].error).toContain('sebelum')
  })
  it('direction tidak valid -> error', () => {
    const rows = parseImportRows(`${header}\n${okRow.replace(',BUY,', ',HOLD,')}`, [], [account])
    expect(rows[0].error).toContain('direction')
  })
  it('angka profit bukan angka -> error', () => {
    const rows = parseImportRows(`${header}\n${okRow.replace(',50,-0.5,0.7,', ',abc,-0.5,0.7,')}`, [], [account])
    expect(rows[0].error).toContain('angka')
  })
})
