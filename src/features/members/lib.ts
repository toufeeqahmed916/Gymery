import type { Status } from '@/components/shared/StatusBadge'
import { APP_URL } from '@/lib/env'
import { todayPK } from '@/lib/format'
import { renderTemplate, type TemplateVars } from '@/lib/whatsapp'
import type { Tables } from '@/types/database'
import type { MemberListRow } from './api'
import { isUnpaid, payPromise } from './late'

export const MEMBER_FILTERS = [
  'all',
  'active',
  'expiring',
  'unpaid',
  'promised',
  'expired',
  'frozen',
  'dues',
  'inactive',
  'archived',
] as const
export type MemberFilter = (typeof MEMBER_FILTERS)[number]

export const MEMBER_SORTS = ['name', 'daysLeft', 'newest', 'dues'] as const
export type MemberSort = (typeof MEMBER_SORTS)[number]

export function matchesFilter(m: MemberListRow, f: MemberFilter): boolean {
  if (f === 'archived') return !m.active
  if (!m.active) return false
  switch (f) {
    case 'all':
      return true
    case 'active':
      return m.status === 'active' || m.status === 'expiring'
    case 'unpaid':
      return isUnpaid(m)
    case 'expired':
      return m.status === 'expired' && !isUnpaid(m)
    case 'promised':
      return payPromise(m, todayPK()) !== null
    case 'dues':
      return m.dues > 0
    case 'inactive':
      return m.is_inactive
    default:
      return m.status === f
  }
}

/** Name or phone, any format: "0300 123", "300123", "ali". */
export function matchesSearch(m: MemberListRow, query: string): boolean {
  const q = query.trim().toLowerCase()
  if (!q) return true
  if (m.full_name.toLowerCase().includes(q) || m.member_code.toLowerCase() === q) return true
  const digits = q.replace(/\D/g, '').replace(/^0/, '')
  return digits.length >= 3 && !!m.phone && m.phone.includes(digits)
}

export function sortMembers(list: MemberListRow[], sort: MemberSort): MemberListRow[] {
  const copy = [...list]
  const big = Number.MAX_SAFE_INTEGER
  switch (sort) {
    case 'daysLeft':
      return copy.sort((a, b) => (a.days_left ?? -big) - (b.days_left ?? -big))
    case 'newest':
      return copy.sort((a, b) => b.join_date.localeCompare(a.join_date))
    case 'dues':
      return copy.sort((a, b) => b.dues - a.dues)
    default:
      return copy.sort((a, b) => a.full_name.localeCompare(b.full_name))
  }
}

/** Status shown on a member row / profile (icon + text, never colour alone). */
export function memberBadge(m: Pick<MemberListRow, 'status' | 'active' | 'days_left'>): Status {
  if (!m.active) return 'inactive'
  return isUnpaid(m) ? 'unpaid' : m.status
}

export const cardLink = (token: string) => `${APP_URL}/m/${token}`

/** Gym's own template (Settings) in the chosen language, falling back to the default text. */
export function messageText(
  templates: Tables<'message_templates'>[] | undefined,
  key: string,
  language: string,
  fallback: string,
  vars: TemplateVars,
): string {
  const body =
    templates?.find((tpl) => tpl.key === key && tpl.language === language)?.body ?? fallback
  return renderTemplate(body, vars)
}
