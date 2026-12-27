import { daysLeft } from '@/lib/format'
import type { Gym } from './session'

export type GymAccess =
  | { kind: 'active'; daysToEnd: number }
  | { kind: 'read_only'; daysToEnd: number }
  | { kind: 'suspended'; daysToEnd: number }
  /** The shared demo login: look around, change nothing (§2). */
  | { kind: 'demo'; daysToEnd: number }

/** One-time deals and the founder's own gym never end (stored as 2099-12-31). */
export const isLifetime = (subscriptionEnd: string) => subscriptionEnd >= '2099-01-01'

/** Read-only when the subscription has ended even before the nightly job runs (§8). */
export function gymAccess(gym: Pick<Gym, 'status' | 'subscription_end' | 'is_demo'>): GymAccess {
  const daysToEnd = daysLeft(gym.subscription_end)
  if (gym.status === 'suspended') return { kind: 'suspended', daysToEnd }
  if (gym.is_demo) return { kind: 'demo', daysToEnd }
  if (gym.status === 'read_only' || daysToEnd < 0) return { kind: 'read_only', daysToEnd }
  return { kind: 'active', daysToEnd }
}
