import { liveQuery } from 'dexie'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { errorMessage } from '@/lib/errors'
import { queryClient } from '@/lib/query-client'
import { supabase } from '@/lib/supabase'
import type { Json, MemberStatusRow } from '@/types/database'
import { offlineDb, type CachedMember, type QueueItem, type QueueKind } from './db'

// ---------------------------------------------------------------- network

/** True when the error means "no internet" rather than "the server said no". */
export function isNetworkError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true
  const msg = (err as { message?: string } | null)?.message ?? ''
  return /failed to fetch|networkerror|load failed|fetch failed|network request failed/i.test(msg)
}

function subscribeOnline(cb: () => void) {
  window.addEventListener('online', cb)
  window.addEventListener('offline', cb)
  return () => {
    window.removeEventListener('online', cb)
    window.removeEventListener('offline', cb)
  }
}

export function useOnline(): boolean {
  return useSyncExternalStore(
    subscribeOnline,
    () => navigator.onLine,
    () => true,
  )
}

// ---------------------------------------------------------------- queue

export async function enqueue(item: {
  id: string
  gymId: string
  kind: QueueKind
  args: Record<string, Json>
  label: string
  file?: Blob | null
}) {
  await offlineDb.queue.put({
    id: item.id,
    gymId: item.gymId,
    kind: item.kind,
    args: item.args,
    label: item.label,
    file: item.file ?? undefined,
    createdAt: Date.now(),
    attempts: 0,
  })
  // In case the connection is actually fine (e.g. a single dropped request).
  void syncQueue(item.gymId)
}

export async function removeQueued(id: string) {
  await offlineDb.queue.delete(id)
}

export async function retryQueued(id: string, gymId: string) {
  await offlineDb.queue.update(id, { error: undefined })
  await syncQueue(gymId)
}

async function upload(bucket: string, path: string, file: Blob) {
  const { error } = await supabase.storage
    .from(bucket)
    .upload(path, file, { contentType: 'image/webp', upsert: true })
  if (error) throw error
  return path
}

/** Sends one queued item. Throws on failure (network or server). */
async function send(item: QueueItem) {
  if (item.kind === 'checkin') {
    const { data, error } = await supabase.rpc('rpc_checkin', item.args as never)
    if (error) throw error
    const result = (data as { result?: string } | null)?.result
    if (result !== 'checked_in' && result !== 'already') {
      throw new Error(result === 'not_found' ? 'member_not_found' : (result ?? 'generic'))
    }
    return
  }

  if (item.kind === 'payment') {
    const args = { ...item.args }
    if (item.file) {
      try {
        args.p_screenshot_url = await upload(
          'payment-proofs',
          `${item.gymId}/${item.id}.webp`,
          item.file,
        )
      } catch (err) {
        if (isNetworkError(err)) throw err
        console.warn('queued payment screenshot', err)
      }
    }
    const { error } = await supabase.rpc('rpc_collect_payment', args as never)
    if (error) throw error
    return
  }

  // member
  const args = { ...item.args }
  if (item.file) {
    try {
      const path = await upload(
        'member-photos',
        `${item.gymId}/${item.id}-${item.createdAt}.webp`,
        item.file,
      )
      args.p_member = { ...(args.p_member as Record<string, Json>), photo_url: path }
    } catch (err) {
      if (isNetworkError(err)) throw err
      console.warn('queued member photo', err)
    }
  }
  const { error } = await supabase.rpc('rpc_add_member', args as never)
  if (error) throw error
}

let running: Promise<number> | null = null

/**
 * Replays this gym's queued items in order. A network error stops the run (try
 * again later); a server error marks that item as failed and moves on. Only the
 * signed-in gym's items are sent: RPCs write into `my_gym_id()`.
 */
export function syncQueue(gymId: string): Promise<number> {
  if (running) return running
  running = (async () => {
    let synced = 0
    if (!navigator.onLine) return synced
    const items = await offlineDb.queue.where('gymId').equals(gymId).sortBy('createdAt')
    for (const item of items) {
      if (item.error) continue
      try {
        await send(item)
        await offlineDb.queue.delete(item.id)
        synced++
      } catch (err) {
        if (isNetworkError(err)) break
        console.warn('offline sync', item.kind, err)
        await offlineDb.queue.update(item.id, {
          attempts: item.attempts + 1,
          error: errorMessage(err),
        })
      }
    }
    if (synced > 0) await queryClient.invalidateQueries({ queryKey: ['gym', gymId] })
    return synced
  })().finally(() => {
    running = null
  })
  return running
}

/** Runs the sync at start, on reconnect and every 30 s while the owner app is open. */
export function useQueueSync(gymId: string, enabled: boolean) {
  useEffect(() => {
    if (!enabled) return
    const run = () => void syncQueue(gymId)
    run()
    window.addEventListener('online', run)
    const timer = window.setInterval(run, 30_000)
    return () => {
      window.removeEventListener('online', run)
      window.clearInterval(timer)
    }
  }, [gymId, enabled])
}

/** Live list of this gym's queued items (re-renders whenever the queue changes). */
export function useQueuedItems(gymId: string): QueueItem[] {
  const [items, setItems] = useState<QueueItem[]>([])
  useEffect(() => {
    const sub = liveQuery(() =>
      offlineDb.queue.where('gymId').equals(gymId).sortBy('createdAt'),
    ).subscribe({
      next: (rows) => setItems(rows),
      error: (err: unknown) => console.warn('offline queue', err),
    })
    return () => sub.unsubscribe()
  }, [gymId])
  return items
}

// ---------------------------------------------------------------- member cache

/** Keeps the scanner's member copy in step with the latest member list. */
export async function cacheMembers(gymId: string, rows: MemberStatusRow[]) {
  const fresh: CachedMember[] = rows
    .filter((m) => m.active)
    .map((m) => ({
      key: `${gymId}:${m.id}`,
      gymId,
      id: m.id,
      member_code: m.member_code,
      full_name: m.full_name,
      phone: m.phone,
      status: m.status,
      end_date: m.end_date,
      pay_by: m.pay_by,
      plan_name: m.plan_name,
      photo_url: m.photo_url,
      streak: m.streak,
      last_checkin_at: m.last_checkin_at,
    }))
  const keep = new Set(fresh.map((m) => m.key))
  await offlineDb.transaction('rw', offlineDb.members, async () => {
    const old = await offlineDb.members.where('gymId').equals(gymId).primaryKeys()
    await offlineDb.members.bulkDelete(old.filter((k) => !keep.has(k)))
    await offlineDb.members.bulkPut(fresh)
  })
}

export function cachedMemberByCode(gymId: string, code: string) {
  return offlineDb.members
    .where('member_code')
    .equals(code.trim().toUpperCase())
    .filter((m) => m.gymId === gymId)
    .first()
}

export async function cachedMembersByPhoneEnd(gymId: string, last4: string) {
  const all = await offlineDb.members.where('gymId').equals(gymId).toArray()
  return all.filter((m) => (m.phone ?? '').replace(/\D/g, '').endsWith(last4))
}
