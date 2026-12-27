import { addDays, addMonths, differenceInCalendarDays, format, parseISO } from 'date-fns'

/**
 * Fee dates. The database has the same rules (plan_end / next_cycle_start, migration 2200);
 * here they only fill in and preview dates on the screens.
 */

const iso = (d: Date) => format(d, 'yyyy-MM-dd')
export const plusDays = (date: string, n: number) => iso(addDays(parseISO(date), n))

/** Later than this the member had left: a renewal starts on the day they come back. */
export const CONTINUE_DAYS = 30

/** Last day of a plan. 30 days = 1 calendar month, 365 = 12 months, else counted in days. */
export function planEnd(start: string, days: number): string {
  const months = days % 365 === 0 ? (days / 365) * 12 : days % 30 === 0 ? days / 30 : null
  if (months === null) return plusDays(start, days - 1)
  const from = parseISO(start)
  const to = addMonths(from, months)
  // 31 Jan + 1 month: ends on the last day of February, so no day is lost
  return iso(to.getDate() < from.getDate() ? to : addDays(to, -1))
}

/** First day of the next plan: continues from the old end date, also when the fee is late. */
export function nextStart(lastEnd: string | null, days: number, today: string): string {
  if (!lastEnd) return today
  const next = plusDays(lastEnd, 1)
  if (lastEnd >= today) return next
  const late = differenceInCalendarDays(parseISO(today), parseISO(lastEnd))
  return late <= CONTINUE_DAYS && planEnd(next, days) >= today ? next : today
}
