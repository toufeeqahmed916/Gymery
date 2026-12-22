import { useQuery } from '@tanstack/react-query'
import {
  addDays,
  addMonths,
  addQuarters,
  addYears,
  differenceInCalendarDays,
  endOfMonth,
  endOfQuarter,
  endOfYear,
  format,
  min,
  parseISO,
  startOfMonth,
  startOfQuarter,
  startOfYear,
} from 'date-fns'
import type { TrendPoint } from '@/components/shared/TrendChart'
import { gymKeys } from '@/features/app/owner'
import { supabase } from '@/lib/supabase'
import type { ExpenseCategory, PaymentMethod } from '@/types/database'

export type Period = 'month' | 'quarter' | 'year'

export type Range = { from: string; to: string; prevFrom: string; prevTo: string }

const iso = (d: Date) => format(d, 'yyyy-MM-dd')

/**
 * The period so far (1st → today) and the previous period up to the same point,
 * e.g. 1–23 Dec vs 1–23 Nov, so the comparison is fair mid-month.
 */
export function periodRange(period: Period, today: string, back = 0): Range {
  const now = parseISO(today)
  const start = { month: startOfMonth, quarter: startOfQuarter, year: startOfYear }[period]
  const end = { month: endOfMonth, quarter: endOfQuarter, year: endOfYear }[period]
  const shift = { month: addMonths, quarter: addQuarters, year: addYears }[period]

  const from = start(shift(now, -back))
  const to = back === 0 ? now : end(from)
  const offset = differenceInCalendarDays(to, from)
  const prevFrom = start(shift(from, -1))
  const prevTo = min([addDays(prevFrom, offset), end(prevFrom)])
  return { from: iso(from), to: iso(to), prevFrom: iso(prevFrom), prevTo: iso(prevTo) }
}

export type Insights = {
  from: string
  to: string
  today: string
  collected: number
  collected_prev: number
  daily: Record<string, number>
  daily_prev: Record<string, number>
  by_method: Partial<Record<PaymentMethod, number>>
  by_plan: { name: string; kind: 'plan' | 'type'; amount: number }[]
  paying_members: number
  pt_revenue: number
  expenses: number
  expenses_prev: number
  expenses_by_category: Partial<Record<ExpenseCategory, number>>
  profit: number
  new_members: number
  renewals: number
  ended: number
  renewed: number
  churned: number
  referrals: number
  leads: number
  leads_joined: number
  status: { active: number; expiring: number; expired: number; frozen: number }
}

export const insightKeys = {
  range: (gymId: string, r: Range) =>
    [...gymKeys.all(gymId), 'payments', 'insights', r.from, r.to, r.prevFrom, r.prevTo] as const,
}

const num = (v: unknown) => Number(v ?? 0)

export function useInsights(gymId: string, range: Range) {
  return useQuery({
    queryKey: insightKeys.range(gymId, range),
    queryFn: async (): Promise<Insights> => {
      const { data, error } = await supabase.rpc('insights', {
        p_from: range.from,
        p_to: range.to,
        p_prev_from: range.prevFrom,
        p_prev_to: range.prevTo,
      })
      if (error) throw error
      const r = data as unknown as Insights
      // bigint sums arrive as numbers or strings depending on size: normalise once
      return {
        ...r,
        collected: num(r.collected),
        collected_prev: num(r.collected_prev),
        pt_revenue: num(r.pt_revenue),
        expenses: num(r.expenses),
        expenses_prev: num(r.expenses_prev),
        profit: num(r.profit),
        by_plan: r.by_plan.map((p) => ({ ...p, amount: num(p.amount) })),
      }
    },
  })
}

/**
 * Cumulative chart for the whole period: days (month), weeks (quarter) or
 * months (year). Future buckets of this period stay empty.
 */
export function buildPeriodTrend(period: Period, ins: Insights, range: Range): TrendPoint[] {
  const from = parseISO(range.from)
  const prevFrom = parseISO(range.prevFrom)
  const periodEnd = { month: endOfMonth, quarter: endOfQuarter, year: endOfYear }[period](from)
  const prevEnd = { month: endOfMonth, quarter: endOfQuarter, year: endOfYear }[period](prevFrom)

  const bucketOf = (start: Date, d: Date) =>
    period === 'year'
      ? d.getMonth()
      : period === 'quarter'
        ? Math.floor(differenceInCalendarDays(d, start) / 7)
        : d.getDate() - 1
  const count = Math.max(bucketOf(from, periodEnd), bucketOf(prevFrom, prevEnd)) + 1

  const sums = (daily: Record<string, number>, start: Date) => {
    const out = new Array<number>(count).fill(0)
    for (const [day, v] of Object.entries(daily)) {
      const b = bucketOf(start, parseISO(day))
      if (b >= 0 && b < count) out[b] = (out[b] ?? 0) + Number(v)
    }
    return out
  }
  const cur = sums(ins.daily, from)
  const prev = sums(ins.daily_prev, prevFrom)
  const lastCur = bucketOf(from, parseISO(range.to))
  const lastPrev = bucketOf(prevFrom, parseISO(range.prevTo))

  let a = 0
  let b = 0
  return Array.from({ length: count }, (_, i) => {
    a += cur[i] ?? 0
    b += prev[i] ?? 0
    const label =
      period === 'year'
        ? format(new Date(2000, i, 1), 'MMM')
        : period === 'quarter'
          ? `W${i + 1}`
          : String(i + 1)
    return { label, current: i <= lastCur ? a : null, previous: i <= lastPrev ? b : null }
  })
}

/** "+12%" style change; null when there is nothing to compare with. */
export function percentChange(now: number, before: number): number | null {
  if (before <= 0) return null
  return Math.round(((now - before) / before) * 100)
}
