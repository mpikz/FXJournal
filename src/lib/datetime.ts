// FXJournal · konversi waktu input WIB <-> UTC.
// Semua input tanggal/jam di UI memakai jam WIB (UTC+7, tanpa DST), sama seperti tampilan.

const WIB_OFFSET_MS = 7 * 3600 * 1000
const pad2 = (n: number) => String(n).padStart(2, '0')

export interface WibParts {
  year: number
  month: number // 0-11
  day: number
  hours: number
  minutes: number
}

export function wibNowParts(): WibParts {
  const w = new Date(Date.now() + WIB_OFFSET_MS)
  return {
    year: w.getUTCFullYear(),
    month: w.getUTCMonth(),
    day: w.getUTCDate(),
    hours: w.getUTCHours(),
    minutes: w.getUTCMinutes(),
  }
}

// ISO/Date -> string input WIB: 'YYYY-MM-DDTHH:mm' atau 'YYYY-MM-DD'.
export function toWibInput(d: string | Date | null | undefined, withTime = true): string {
  if (!d) return ''
  const date = typeof d === 'string' ? new Date(d) : d
  if (Number.isNaN(date.getTime())) return ''
  const w = new Date(date.getTime() + WIB_OFFSET_MS)
  const base = `${w.getUTCFullYear()}-${pad2(w.getUTCMonth() + 1)}-${pad2(w.getUTCDate())}`
  return withTime ? `${base}T${pad2(w.getUTCHours())}:${pad2(w.getUTCMinutes())}` : base
}

// String input WIB ('YYYY-MM-DD' atau 'YYYY-MM-DDTHH:mm') -> ISO UTC.
// Mengembalikan null kalau kosong / tidak valid.
export function fromWibInput(v: string | null | undefined): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?$/.exec((v ?? '').trim())
  if (!m) return null
  const year = Number(m[1])
  const month = Number(m[2]) - 1
  const day = Number(m[3])
  const hours = Number(m[4] ?? '0')
  const minutes = Number(m[5] ?? '0')
  if (hours > 23 || minutes > 59) return null
  const ms = Date.UTC(year, month, day, hours, minutes) - WIB_OFFSET_MS
  // Tolak tanggal yang digulirkan Date.UTC (mis. 31 Februari).
  const w = new Date(ms + WIB_OFFSET_MS)
  if (
    w.getUTCFullYear() !== year ||
    w.getUTCMonth() !== month ||
    w.getUTCDate() !== day ||
    w.getUTCHours() !== hours ||
    w.getUTCMinutes() !== minutes
  ) {
    return null
  }
  return new Date(ms).toISOString()
}

export function formatWibInput(p: WibParts, withTime = true): string {
  const base = `${p.year}-${pad2(p.month + 1)}-${pad2(p.day)}`
  return withTime ? `${base}T${pad2(p.hours)}:${pad2(p.minutes)}` : base
}

// Parse string input WIB menjadi komponen kalender (tanpa tergantung zona waktu browser).
export function parseWibInput(v: string): WibParts | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?$/.exec(v.trim())
  if (!m) return null
  const p: WibParts = {
    year: Number(m[1]),
    month: Number(m[2]) - 1,
    day: Number(m[3]),
    hours: Number(m[4] ?? '0'),
    minutes: Number(m[5] ?? '0'),
  }
  if (p.month < 0 || p.month > 11 || p.day < 1 || p.day > 31 || p.hours > 23 || p.minutes > 59) return null
  return p
}
