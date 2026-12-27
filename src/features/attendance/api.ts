import { useQuery, useQueryClient } from '@tanstack/react-query'
import { subDays, parseISO, format } from 'date-fns'
import { gymKeys } from '@/features/app/owner'
import { formatDate, todayPK } from '@/lib/format'
import { supabase } from '@/lib/supabase'
import { offlineDb, type CachedMember } from '@/offline/db'
import { cachedMemberByCode, enqueue, isNetworkError } from '@/offline/queue'
import type { GymSettings, MemberStatus, Tables } from '@/types/database'

export type CheckinRow = Tables<'checkins'>

export const attendanceKeys = {
  all: (gymId: string) => ['gym', gymId, 'attendance'] as const,
  day: (gymId: string, date: string) => ['gym', gymId, 'attendance', 'day', date] as const,
  peak: (gymId: string) => ['gym', gymId, 'attendance', 'peak'] as const,
}

// ---------------------------------------------------------------- check-in

export type CheckinMember = {
  id: string
  full_name: string
  photo_url: string | null
  member_code: string
  phone: string | null
  status: MemberStatus
  plan_name: string | null
  end_date: string | null
  pay_by: string | null
}

export type CheckinOutcome = {
  result: 'checked_in' | 'already' | 'expired' | 'frozen' | 'not_found'
  /** promised = plan ended, but the member said when they will pay */
  warning?: 'expired' | 'frozen' | 'promised' | null
  member?: CheckinMember
  checked_at?: string
  streak?: number
  /** Saved on this phone; sent when the internet is back. */
  offline?: boolean
}

export type CheckinTarget = { code: string } | { memberId: string }

type CheckinOptions = {
  gymId: string
  settings: GymSettings
  source: 'qr' | 'manual'
  allowExpired: boolean
}

function toCheckinMember(m: CachedMember): CheckinMember {
  return {
    id: m.id,
    full_name: m.full_name,
    photo_url: m.photo_url,
    member_code: m.member_code,
    phone: m.phone,
    status: m.status,
    plan_name: m.plan_name,
    end_date: m.end_date,
    pay_by: m.pay_by ?? null,
  }
}

/** Remembers today's check-in on the phone so an offline re-scan says "already". */
async function markCachedCheckin(gymId: string, memberId: string, at: string, streak?: number) {
  await offlineDb.members
    .update(`${gymId}:${memberId}`, {
      last_checkin_at: at,
      ...(streak !== undefined ? { streak } : {}),
    })
    .catch(() => undefined)
}

/**
 * Offline check-in (§12): decide from the cached member list and queue the
 * check-in. The desk's decision stands at sync time (p_allow_expired = true).
 */
async function offlineCheckin(target: CheckinTarget, o: CheckinOptions): Promise<CheckinOutcome> {
  const m =
    'code' in target
      ? await cachedMemberByCode(o.gymId, target.code)
      : await offlineDb.members.get(`${o.gymId}:${target.memberId}`)
  if (!m) return { result: 'not_found' }

  const today = todayPK()
  const member = toCheckinMember(m)
  if (m.last_checkin_at && formatDate(m.last_checkin_at, 'yyyy-MM-dd') === today) {
    return { result: 'already', member, checked_at: m.last_checkin_at, offline: true }
  }

  const expired = !m.end_date || m.end_date < today
  const problem = m.status === 'frozen' ? 'frozen' : expired ? 'expired' : null
  const promised = problem === 'expired' && !!m.pay_by && m.pay_by >= today
  if (problem && !promised && o.settings.block_expired_checkin && !o.allowExpired) {
    return { result: problem, member }
  }

  const at = new Date().toISOString()
  const id = crypto.randomUUID()
  await enqueue({
    id,
    gymId: o.gymId,
    kind: 'checkin',
    label: m.full_name,
    args: {
      p_id: id,
      p_member_id: m.id,
      p_checked_at: at,
      p_source: 'offline_sync',
      p_allow_expired: true,
    },
  })
  await markCachedCheckin(o.gymId, m.id, at)
  return {
    result: 'checked_in',
    warning: promised ? 'promised' : problem,
    member,
    checked_at: at,
    offline: true,
  }
}

export function useCheckin(gymId: string, settings: GymSettings) {
  const qc = useQueryClient()
  return async (
    target: CheckinTarget,
    opts: { source: 'qr' | 'manual'; allowExpired?: boolean },
  ): Promise<CheckinOutcome> => {
    const o = { gymId, settings, source: opts.source, allowExpired: !!opts.allowExpired }
    if (!navigator.onLine) return offlineCheckin(target, o)

    const { data, error } = await supabase.rpc('rpc_checkin', {
      p_id: crypto.randomUUID(),
      p_member_code: 'code' in target ? target.code : null,
      p_member_id: 'memberId' in target ? target.memberId : null,
      p_source: opts.source,
      p_allow_expired: o.allowExpired,
    })
    if (error) {
      if (isNetworkError(error)) return offlineCheckin(target, o)
      throw error
    }
    const r = data as unknown as CheckinOutcome
    if (r.result === 'checked_in' && r.member && r.checked_at) {
      void markCachedCheckin(gymId, r.member.id, r.checked_at, r.streak)
      void qc.invalidateQueries({ queryKey: attendanceKeys.all(gymId) })
      // The member list shows last check-in / inactive: refresh it next time it is opened.
      void qc.invalidateQueries({ queryKey: gymKeys.members(gymId), refetchType: 'none' })
      if (r.member) void qc.invalidateQueries({ queryKey: gymKeys.member(gymId, r.member.id) })
    }
    return r
  }
}

// ---------------------------------------------------------------- attendance

export function useDayCheckins(gymId: string, date: string) {
  const isToday = date === todayPK()
  return useQuery({
    queryKey: attendanceKeys.day(gymId, date),
    refetchInterval: isToday ? 30_000 : false,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('checkins')
        .select('*')
        .eq('gym_id', gymId)
        .eq('checkin_date', date)
        .order('checked_at', { ascending: false })
      if (error) throw error
      return data
    },
  })
}

export const PEAK_DAYS = 30

/** Check-ins per hour of day (Pakistan time) over the last 30 days. */
export function usePeakHours(gymId: string) {
  return useQuery({
    queryKey: attendanceKeys.peak(gymId),
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const from = format(subDays(parseISO(todayPK()), PEAK_DAYS - 1), 'yyyy-MM-dd')
      const { data, error } = await supabase
        .from('checkins')
        .select('checked_at')
        .eq('gym_id', gymId)
        .gte('checkin_date', from)
        .limit(20_000)
      if (error) throw error
      const hours = Array.from({ length: 24 }, () => 0)
      for (const row of data) {
        const h = Number(formatDate(row.checked_at, 'H'))
        hours[h] = (hours[h] ?? 0) + 1
      }
      return hours
    },
  })
}
