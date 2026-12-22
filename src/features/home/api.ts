import { useQuery } from '@tanstack/react-query'
import { addMonths, format, getDaysInMonth, parseISO } from 'date-fns'
import { todayPK } from '@/lib/format'
import { supabase } from '@/lib/supabase'

export type Dashboard = {
  today: string
  collected_month: number
  expected_month: number
  due_today: number
  pending_amount: number
  pending_members: number
  expiring: number
  inactive: number
  checkins_today: number
  new_leads: number
  trials_ending: number
}

// trend + latest live under ['gym', id, 'payments', …], so collecting or voiding a fee
// (which invalidates every payments query) refreshes them too.
export const homeKeys = {
  dashboard: (gymId: string) => ['gym', gymId, 'dashboard'] as const,
  trend: (gymId: string) => ['gym', gymId, 'payments', 'trend'] as const,
  latest: (gymId: string) => ['gym', gymId, 'payments', 'latest'] as const,
}

/** Home numbers (v_today_dashboard), refreshed every minute while Home is open. */
export function useDashboard(gymId: string) {
  return useQuery({
    queryKey: homeKeys.dashboard(gymId),
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('v_today_dashboard', { p_gym_id: gymId })
      if (error) throw error
      const d = (data ?? {}) as Record<string, unknown>
      const n = (k: keyof Dashboard) => Number(d[k] ?? 0)
      return {
        today: String(d.today ?? todayPK()),
        collected_month: n('collected_month'),
        expected_month: n('expected_month'),
        due_today: n('due_today'),
        pending_amount: n('pending_amount'),
        pending_members: n('pending_members'),
        expiring: n('expiring'),
        inactive: n('inactive'),
        checkins_today: n('checkins_today'),
        new_leads: n('new_leads'),
        trials_ending: n('trials_ending'),
      } satisfies Dashboard
    },
  })
}

export type TrendSeries = {
  points: { label: string; current: number | null; previous: number | null }[]
  thisMonth: number
  lastMonthSameDay: number
  lastMonth: number
}

/**
 * Running total of collections, day by day, this month vs last month (Home
 * "Collection trend"). Future days of this month stay empty.
 */
export function useCollectionTrend(gymId: string) {
  return useQuery({
    queryKey: homeKeys.trend(gymId),
    queryFn: async (): Promise<TrendSeries> => {
      const { data, error } = await supabase.rpc('dashboard_trend', { p_gym_id: gymId })
      if (error) throw error
      return buildTrend((data ?? {}) as Record<string, number>, todayPK())
    },
  })
}

export function buildTrend(perDay: Record<string, number>, today: string): TrendSeries {
  const now = parseISO(today)
  const prev = addMonths(now, -1)
  const thisKey = format(now, 'yyyy-MM')
  const prevKey = format(prev, 'yyyy-MM')
  const days = getDaysInMonth(now)
  const prevDays = getDaysInMonth(prev)
  const todayN = now.getDate()

  let cur = 0
  let old = 0
  let lastMonthSameDay = 0
  const points: TrendSeries['points'] = []
  for (let d = 1; d <= Math.max(days, prevDays); d++) {
    const dd = String(d).padStart(2, '0')
    old += Number(perDay[`${prevKey}-${dd}`] ?? 0)
    if (d <= todayN) cur += Number(perDay[`${thisKey}-${dd}`] ?? 0)
    if (d === todayN) lastMonthSameDay = old
    if (d > days) continue
    points.push({
      label: String(d),
      current: d <= todayN ? cur : null,
      previous: d <= prevDays ? old : null,
    })
  }
  if (todayN > prevDays) lastMonthSameDay = old
  return { points, thisMonth: cur, lastMonthSameDay, lastMonth: old }
}

/** Last 5 payments for the Home list. */
export function useLatestPayments(gymId: string) {
  return useQuery({
    queryKey: homeKeys.latest(gymId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('payments')
        .select('*')
        .eq('gym_id', gymId)
        .order('paid_at', { ascending: false })
        .order('receipt_no', { ascending: false })
        .limit(5)
      if (error) throw error
      return data
    },
  })
}
