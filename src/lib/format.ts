import { differenceInCalendarDays, parseISO } from 'date-fns'
import { formatInTimeZone } from 'date-fns-tz'

/** All business date logic runs in Pakistan time (CLAUDE.md §8). */
export const GYM_TIMEZONE = 'Asia/Karachi'

export type DigitGrouping = 'lakh' | 'international'

const groupingLocale: Record<DigitGrouping, string> = {
  lakh: 'en-IN', // 2,48,600
  international: 'en-US', // 248,600
}

/** Formats an integer amount with lakh (default) or international grouping. */
export function formatNumber(value: number, grouping: DigitGrouping = 'lakh'): string {
  return new Intl.NumberFormat(groupingLocale[grouping], { maximumFractionDigits: 0 }).format(
    Math.trunc(value),
  )
}

/** Money is always integer rupees. `formatRs(248600)` → "Rs 2,48,600". */
export function formatRs(value: number, grouping: DigitGrouping = 'lakh'): string {
  const sign = value < 0 ? '-' : ''
  return `${sign}Rs ${formatNumber(Math.abs(value), grouping)}`
}

/**
 * Short money for tight spots (hero stat strip): "Rs 9,500", "Rs 11.5k", then
 * "Rs 1.2L" / "Rs 1.5Cr" (lakh) or "Rs 1.2M" (international). Below 10,000 it is the full amount.
 */
export function formatCompactRs(value: number, grouping: DigitGrouping = 'lakh'): string {
  const v = Math.abs(value)
  const sign = value < 0 ? '-' : ''
  const short = (n: number) => {
    const r = Math.round(n * 10) / 10
    return Number.isInteger(r) || r >= 100 ? r.toFixed(0) : r.toFixed(1)
  }
  if (grouping === 'lakh') {
    if (v >= 1_00_00_000) return `${sign}Rs ${short(v / 1_00_00_000)}Cr`
    if (v >= 1_00_000) return `${sign}Rs ${short(v / 1_00_000)}L`
  } else if (v >= 1_000_000) return `${sign}Rs ${short(v / 1_000_000)}M`
  if (v >= 10_000) return `${sign}Rs ${short(v / 1_000)}k`
  return formatRs(value, grouping)
}

/**
 * Splits a formatted amount so the last digit group can be shown lighter
 * (AmountDisplay, §6.1): 248600 → { head: "2,48,", tail: "600" }.
 */
export function splitAmount(
  value: number,
  grouping: DigitGrouping = 'lakh',
): { head: string; tail: string } {
  const formatted = formatNumber(Math.abs(value), grouping)
  const i = formatted.lastIndexOf(',')
  const sign = value < 0 ? '-' : ''
  if (i === -1) return { head: sign, tail: formatted }
  return { head: sign + formatted.slice(0, i + 1), tail: formatted.slice(i + 1) }
}

/** Today's date in Pakistan as `yyyy-MM-dd`. */
export function todayPK(now: Date = new Date()): string {
  return formatInTimeZone(now, GYM_TIMEZONE, 'yyyy-MM-dd')
}

/** Formats a timestamp or `yyyy-MM-dd` date in Pakistan time. Default: "24 Jan 2026". */
export function formatDate(value: Date | string, pattern = 'd MMM yyyy'): string {
  const date = typeof value === 'string' ? parseISO(value) : value
  return formatInTimeZone(date, GYM_TIMEZONE, pattern)
}

/** Time in Pakistan, e.g. "6:42 AM". */
export function formatTime(value: Date | string): string {
  return formatDate(value, 'h:mm a')
}

/**
 * Days left until (and including) an end date, counted in Pakistan time.
 * End date today → 0, tomorrow → 1, yesterday → -1.
 */
export function daysLeft(endDate: string, now: Date = new Date()): number {
  return differenceInCalendarDays(parseISO(endDate), parseISO(todayPK(now)))
}

/** `03001234567` → `+923001234567` (storage format). Returns null if not a PK mobile. */
export function toStoragePhonePK(input: string): string | null {
  const digits = input.replace(/\D/g, '')
  if (/^03\d{9}$/.test(digits)) return `+92${digits.slice(1)}`
  if (/^923\d{9}$/.test(digits)) return `+${digits}`
  return null
}

/** `+923001234567` → `0300 1234567` for display. */
export function formatPhonePK(stored: string): string {
  const digits = stored.replace(/\D/g, '')
  const local = digits.startsWith('92') ? `0${digits.slice(2)}` : digits
  return local.length === 11 ? `${local.slice(0, 4)} ${local.slice(4)}` : local
}

/**
 * On Urdu screens, wraps a value that has Latin letters in invisible direction marks so
 * "23 Dec 2026" or a plan name is not reordered. Links and emails are left untouched.
 */
export function isolate(value: string): string {
  if (typeof document === 'undefined' || document.documentElement.lang !== 'ur') return value
  if (!/[A-Za-z]/.test(value) || /:\/\/|@/.test(value)) return value
  return `\u2068${value}\u2069`
}

/** "Monthly · 20 days left": joins the parts that exist; mixed scripts keep their order. */
export function dotJoin(...parts: (string | number | null | undefined | false)[]): string {
  const shown = parts.filter((p) => p !== null && p !== undefined && p !== false && p !== '')
  const mark = typeof document !== 'undefined' && document.documentElement.lang === 'ur'
  return shown.map((p) => (mark ? `\u2068${p}\u2069` : String(p))).join(' · ')
}

/** Removes pasted code tags ("<b>Ali</b>" → "Ali"). "age < 30" is left alone. */
export function stripTags(value: string): string {
  return value.replace(/<\/?[a-z][^<>]*>/gi, '')
}
