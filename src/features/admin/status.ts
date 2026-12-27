import { daysLeft } from '@/lib/format'
import type { AdminGymRow } from '@/types/database'

export type AdminGymStatus = 'demo' | 'suspended' | 'read_only' | 'expiring' | 'active'

export function adminGymStatus(
  g: Pick<AdminGymRow, 'is_demo' | 'status' | 'subscription_end'>,
): AdminGymStatus {
  if (g.is_demo) return 'demo'
  if (g.status === 'suspended') return 'suspended'
  const left = daysLeft(g.subscription_end)
  if (g.status === 'read_only' || left < 0) return 'read_only'
  if (left <= 7) return 'expiring'
  return 'active'
}

export const TODO_KINDS = ['renewal', 'ended', 'notStarted'] as const
export type TodoKind = (typeof TODO_KINDS)[number]

/** What the founder should do about this gym today; each gym is in one group at most. */
export function todoKind(
  g: Pick<AdminGymRow, 'setup_done' | 'owner_must_change_password'>,
  status: AdminGymStatus,
): TodoKind | null {
  if (status === 'read_only') return 'ended'
  if (status === 'expiring') return 'renewal'
  if (status === 'active' && (g.owner_must_change_password || !g.setup_done)) return 'notStarted'
  return null
}
