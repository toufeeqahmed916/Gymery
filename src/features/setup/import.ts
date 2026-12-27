import { toStoragePhonePK, stripTags } from '@/lib/format'
import type { Gender } from '@/types/database'

/** Columns Gymery can import from a register (§7.2.1). Only the name is required. */
export const IMPORT_FIELDS = [
  'full_name',
  'phone',
  'gender',
  'join_date',
  'plan',
  'end_date',
  'dues',
] as const
export type ImportField = (typeof IMPORT_FIELDS)[number]
export type Mapping = Record<ImportField, number> // column index, -1 = not in file

export const MAX_ROWS = 2000

export type Sheet = { headers: string[]; rows: unknown[][] }

/** Reads the first sheet of .xlsx / .xls / .csv. SheetJS is loaded only here. */
export async function readSheet(file: File): Promise<Sheet> {
  const XLSX = await import('xlsx')
  // CSV/text: keep cells as typed. SheetJS would read 01/03/2025 the US way (3 Jan);
  // parseDate below reads it day-first, as written in Pakistan.
  const isText = /\.(csv|txt)$/i.test(file.name) || file.type === 'text/csv'
  const wb = XLSX.read(await file.arrayBuffer(), { cellDates: true, raw: isText })
  const first = wb.SheetNames[0]
  const ws = first ? wb.Sheets[first] : undefined
  if (!ws) throw new Error('empty_file')
  const all = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: true, defval: '' })
  const filled = (r: unknown[]) => r.filter((c) => String(c ?? '').trim() !== '').length
  const headerAt = all.findIndex((r) => filled(r) >= 2)
  if (headerAt === -1) throw new Error('empty_file')
  const headers = (all[headerAt] ?? []).map((h, i) => String(h ?? '').trim() || `#${i + 1}`)
  const rows = all.slice(headerAt + 1).filter((r) => filled(r) > 0)
  if (rows.length === 0) throw new Error('empty_file')
  if (rows.length > MAX_ROWS) throw new Error('too_many_rows')
  return { headers, rows }
}

// English, Roman Urdu and Urdu header words seen in gym registers
const GUESS: Record<ImportField, RegExp> = {
  full_name: /name|naam|member|نام|ممبر/i,
  phone: /phone|mobile|cell|contact|number|whats|no\.?$|فون|موبائل|نمبر/i,
  gender: /gender|\bsex\b|\bm ?\/ ?f\b|جنس/i,
  join_date: /join|admission|start|registered|شمولیت|داخلہ/i,
  plan: /plan|package|membership|type|پلان|پیکج/i,
  end_date: /\bend\b|expir|valid|till|due ?date|renew|ختم|تک/i,
  dues: /due|balance|pending|baqaya|remaining|outstanding|بقایا|باقی/i,
}

export function guessMapping(headers: string[]): Mapping {
  const used = new Set<number>()
  const mapping = {} as Mapping
  // most specific first so "Due date" goes to end_date and "Dues" to dues
  const order: ImportField[] = [
    'end_date',
    'join_date',
    'phone',
    'dues',
    'gender',
    'plan',
    'full_name',
  ]
  for (const field of order) {
    const i = headers.findIndex((h, idx) => !used.has(idx) && GUESS[field].test(h))
    mapping[field] = i
    if (i !== -1) used.add(i)
  }
  return mapping
}

const iso = (y: number, m: number, d: number) => {
  const date = new Date(Date.UTC(y, m - 1, d))
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) {
    return null
  }
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']

/** Excel dates, serial numbers, 2026-01-24, 24/01/2026 (day first, as in Pakistan), 24 Jan 26. */
export function parseDate(value: unknown): string | null {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return iso(value.getFullYear(), value.getMonth() + 1, value.getDate())
  }
  if (typeof value === 'number' && value > 20000 && value < 80000) {
    const d = new Date(Date.UTC(1899, 11, 30) + Math.round(value) * 864e5)
    return iso(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate())
  }
  const s = String(value ?? '')
    .trim()
    .toLowerCase()
  if (!s) return null
  const year = (y: string) => (y.length === 2 ? 2000 + Number(y) : Number(y))
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(s)
  if (m) return iso(Number(m[1]), Number(m[2]), Number(m[3]))
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})$/.exec(s)
  if (m) return iso(year(m[3] ?? ''), Number(m[2]), Number(m[1]))
  m = /^(\d{1,2})[\s-]+([a-z]{3})[a-z]*[\s,-]+(\d{2}|\d{4})$/.exec(s)
  if (m) return iso(year(m[3] ?? ''), MONTHS.indexOf(m[2] ?? '') + 1, Number(m[1]))
  m = /^([a-z]{3})[a-z]*\s+(\d{1,2}),?\s+(\d{4})$/.exec(s)
  if (m) return iso(Number(m[3]), MONTHS.indexOf(m[1] ?? '') + 1, Number(m[2]))
  return null
}

/** 03001234567, 0300-1234567, +92 300 1234567, 3001234567 (Excel drops the 0). */
export function parsePhone(value: unknown): string | null {
  const digits = String(value ?? '').replace(/\D/g, '')
  if (/^3\d{9}$/.test(digits)) return `+92${digits}`
  return toStoragePhonePK(digits)
}

export function parseGender(value: unknown): Gender | null {
  const s = String(value ?? '')
    .trim()
    .toLowerCase()
  if (/^(m|male|man|boy|mard|مرد|لڑکا)$/.test(s)) return 'male'
  if (/^(f|female|woman|girl|aurat|عورت|خاتون|لڑکی)$/.test(s)) return 'female'
  return null
}

/** "Rs 1,500" / "1500/-" → 1500. Empty → 0. Not a number → null. */
export function parseRupees(value: unknown): number | null {
  if (typeof value === 'number') return value >= 0 ? Math.round(value) : null
  const s = String(value ?? '')
    .replace(/rs\.?|pkr|\/-|,|\s/gi, '')
    .trim()
  if (!s) return 0
  return /^\d{1,9}(\.\d+)?$/.test(s) ? Math.round(Number(s)) : null
}

export const cell = (row: unknown[], i: number) => (i >= 0 ? row[i] : undefined)
export const text = (v: unknown) => String(v ?? '').trim()

/** Short sample of a cell for the column picker ("15 Jan 2027" rather than a Date dump). */
export const sample = (v: unknown) =>
  (v instanceof Date ? (parseDate(v) ?? '') : text(v)).slice(0, 18)

/** Plan text in the file → one of the gym's plans, by name or by length ("3 months" → 90 days). */
export function guessPlan(
  value: string,
  plans: { id: string; name: string; duration_days: number }[],
): string {
  const s = value.trim().toLowerCase()
  if (!s) return ''
  const byName = plans.find((p) => p.name.toLowerCase() === s)
  if (byName) return byName.id
  const days = /year|annual|12\s*m|سال/.test(s)
    ? 365
    : /half|6\s*m|چھ/.test(s)
      ? 180
      : /quarter|3\s*m|تین/.test(s)
        ? 90
        : /month|1\s*m|ماہ|مہینہ/.test(s)
          ? 30
          : 0
  return (
    plans.find((p) => p.duration_days === days)?.id ??
    plans.find((p) => s.includes(p.name.toLowerCase()) || p.name.toLowerCase().includes(s))?.id ??
    ''
  )
}

export type ImportIssue = 'noName' | 'badPhone' | 'badDate' | 'badDues' | 'noPlan'

export type PreviewRow = {
  line: number
  full_name: string
  phone: string | null
  gender: Gender | null
  join_date: string | null
  plan_id: string
  end_date: string | null
  dues: number
  issues: ImportIssue[]
  duplicate: 'existing' | 'file' | null
}

export function buildPreview(
  sheet: Sheet,
  mapping: Mapping,
  planMap: Record<string, string>,
  existingPhones: Set<string>,
): PreviewRow[] {
  const seen = new Set<string>()
  return sheet.rows.map((row, i) => {
    const issues: ImportIssue[] = []
    const full_name = stripTags(text(cell(row, mapping.full_name)))
      .replace(/\s+/g, ' ')
      .trim()
    if (full_name.length < 2) issues.push('noName')

    const phoneRaw = text(cell(row, mapping.phone))
    const phone = phoneRaw ? parsePhone(phoneRaw) : null
    if (phoneRaw && !phone) issues.push('badPhone')

    const joinRaw = cell(row, mapping.join_date)
    const join_date = parseDate(joinRaw)
    const endRaw = cell(row, mapping.end_date)
    const end_date = parseDate(endRaw)
    if ((text(joinRaw) && !join_date) || (text(endRaw) && !end_date)) issues.push('badDate')

    const plan_id = planMap[text(cell(row, mapping.plan)).toLowerCase()] ?? ''
    if (end_date && !plan_id) issues.push('noPlan')

    const dues = parseRupees(cell(row, mapping.dues))
    if (dues === null) issues.push('badDues')

    let duplicate: PreviewRow['duplicate'] = null
    if (phone && existingPhones.has(phone)) duplicate = 'existing'
    else if (phone && seen.has(phone)) duplicate = 'file'
    if (phone) seen.add(phone)

    return {
      line: i + 2,
      full_name,
      phone,
      gender: parseGender(cell(row, mapping.gender)),
      join_date,
      plan_id,
      end_date,
      dues: dues ?? 0,
      issues,
      duplicate,
    }
  })
}

/** Sample file owners can fill in (opens in Excel). */
export function sampleCsv(): Blob {
  const rows = [
    ['Name', 'Phone', 'Gender', 'Join date', 'Plan', 'Valid till', 'Dues'],
    ['Ali Raza', '03001234567', 'Male', '01/03/2025', 'Monthly', '15/01/2027', '0'],
    ['Sana Iqbal', '03211234567', 'Female', '10/11/2026', 'Quarterly', '09/02/2027', '1500'],
  ]
  return new Blob(['\ufeff' + rows.map((r) => r.join(',')).join('\r\n')], {
    type: 'text/csv;charset=utf-8',
  })
}
