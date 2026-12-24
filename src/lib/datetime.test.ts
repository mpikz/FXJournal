import { describe, expect, it } from 'vitest'
import { formatWibInput, fromWibInput, parseWibInput, toWibInput } from './datetime'

describe('konversi input WIB <-> UTC', () => {
  it('ISO UTC -> string input WIB', () => {
    expect(toWibInput('2026-01-01T20:00:00Z')).toBe('2026-01-02T03:00')
    expect(toWibInput('2026-01-01T20:00:00Z', false)).toBe('2026-01-02')
    expect(toWibInput('2026-01-01T08:30:00Z')).toBe('2026-01-01T15:30')
  })

  it('kosong / invalid -> string kosong', () => {
    expect(toWibInput(null)).toBe('')
    expect(toWibInput('bukan-tanggal')).toBe('')
  })

  it('string input WIB -> ISO UTC', () => {
    expect(fromWibInput('2026-01-02T03:00')).toBe('2026-01-01T20:00:00.000Z')
    expect(fromWibInput('2026-01-02')).toBe('2026-01-01T17:00:00.000Z')
  })

  it('roundtrip tanggal jam tetap sama', () => {
    const iso = '2026-03-15T17:45:00.000Z'
    expect(fromWibInput(toWibInput(iso))).toBe(iso)
  })

  it('input kosong / tidak valid ditolak', () => {
    expect(fromWibInput('')).toBeNull()
    expect(fromWibInput('abc')).toBeNull()
    expect(fromWibInput('2026-02-31')).toBeNull()
    expect(fromWibInput('2026-01-02T25:00')).toBeNull()
  })

  it('parse & format komponen WIB', () => {
    const p = parseWibInput('2026-01-02T03:05')
    expect(p).toEqual({ year: 2026, month: 0, day: 2, hours: 3, minutes: 5 })
    expect(p && formatWibInput(p)).toBe('2026-01-02T03:05')
    expect(p && formatWibInput(p, false)).toBe('2026-01-02')
    expect(parseWibInput('2026-13-01')).toBeNull()
  })
})
