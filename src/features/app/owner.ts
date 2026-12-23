import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useRouteLoaderData } from 'react-router'
import { gymAccess } from '@/features/auth/access'
import {
  authStateQuery,
  supportGymQuery,
  type Gym,
  type OwnerContext,
} from '@/features/auth/session'
import type { GymSettings, Json } from '@/types/database'

export const DEFAULT_SETTINGS: GymSettings = {
  expiring_days: 7,
  inactive_days: 7,
  reminder_days: [7, 3, 1],
  block_expired_checkin: true,
  digit_grouping: 'lakh',
  payment_accounts: '',
  referral_reward: '',
  language: 'en',
}

/** gyms.settings with defaults filled in (older rows may miss keys). */
export function gymSettings(raw: Json): GymSettings {
  const s = (
    raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
  ) as Partial<GymSettings>
  return { ...DEFAULT_SETTINGS, ...s }
}

/** Gym-scoped query keys (§13): ['gym', gymId, ...]. */
export const gymKeys = {
  all: (gymId: string) => ['gym', gymId] as const,
  plans: (gymId: string) => ['gym', gymId, 'plans'] as const,
  trainers: (gymId: string) => ['gym', gymId, 'trainers'] as const,
  templates: (gymId: string) => ['gym', gymId, 'templates'] as const,
  members: (gymId: string) => ['gym', gymId, 'members'] as const,
  member: (gymId: string, memberId: string) => ['gym', gymId, 'member', memberId] as const,
  photos: (gymId: string) => ['gym', gymId, 'photos'] as const,
}

export type OwnerGym = {
  gym: Gym
  settings: GymSettings
  /** Support mode, read-only or suspended gym: hide every write action. */
  readOnly: boolean
  support: boolean
}

/**
 * The gym the owner app is showing. Loader data gives the first value; the
 * cached query keeps it fresh after settings / setup changes.
 */
export function useOwnerGym(): OwnerGym {
  const app = useRouteLoaderData('app') as OwnerContext | undefined
  const setup = useRouteLoaderData('setup') as OwnerContext | undefined
  const ctx = app ?? setup
  if (!ctx) throw new Error('useOwnerGym outside the owner routes')

  const auth = useQuery({ ...authStateQuery, enabled: !ctx.support })
  const support = useQuery({ ...supportGymQuery(ctx.gym.id), enabled: ctx.support })
  const gym = (ctx.support ? support.data : auth.data?.gym) ?? ctx.gym

  return {
    gym,
    settings: gymSettings(gym.settings),
    readOnly: ctx.support || gymAccess(gym).kind !== 'active',
    support: ctx.support,
  }
}

/** Selling PT or an add-on adds an invoice: dues, Home and Insights all change. */
export function useInvalidateMemberMoney(gymId: string, memberId: string) {
  const qc = useQueryClient()
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: gymKeys.member(gymId, memberId) }),
      qc.invalidateQueries({ queryKey: gymKeys.members(gymId) }),
      qc.invalidateQueries({ queryKey: [...gymKeys.all(gymId), 'dashboard'] }),
      qc.invalidateQueries({ queryKey: [...gymKeys.all(gymId), 'payments'] }),
    ])
}
