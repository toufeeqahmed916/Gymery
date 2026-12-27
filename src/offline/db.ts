import Dexie, { type EntityTable } from 'dexie'
import type { Json, MemberStatus } from '@/types/database'

/**
 * Offline store (CLAUDE.md §12). Two tables:
 * - `queue`: check-ins, payments and new members saved while offline. The item id is
 *   the client UUID sent as `p_id`, so replaying an item twice is harmless (idempotent RPCs).
 * - `members`: a small copy of the member list for the check-in scanner (lookup by
 *   member_code / last 4 phone digits when the internet is down).
 */

export type QueueKind = 'checkin' | 'payment' | 'member'

export type QueueItem = {
  id: string
  gymId: string
  kind: QueueKind
  /** RPC arguments, exactly as they will be sent. */
  args: Record<string, Json>
  /** Optional image uploaded before the RPC (payment screenshot / member photo). */
  file?: Blob
  /** Shown in the offline banner list, e.g. the member's name. */
  label: string
  createdAt: number
  attempts: number
  /** Set when the server refused the item (not a network problem). */
  error?: string
}

export type CachedMember = {
  /** `${gymId}:${memberId}` */
  key: string
  gymId: string
  id: string
  member_code: string
  full_name: string
  phone: string | null
  status: MemberStatus
  end_date: string | null
  /** "Will pay on" date; missing in copies saved before it existed */
  pay_by?: string | null
  plan_name: string | null
  photo_url: string | null
  streak: number
  last_checkin_at: string | null
}

class OfflineDb extends Dexie {
  queue!: EntityTable<QueueItem, 'id'>
  members!: EntityTable<CachedMember, 'key'>

  constructor() {
    super('gymery-offline')
    this.version(1).stores({
      queue: 'id, gymId, kind, createdAt',
      members: 'key, gymId, member_code',
    })
  }
}

export const offlineDb = new OfflineDb()
