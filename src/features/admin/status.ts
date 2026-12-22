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
