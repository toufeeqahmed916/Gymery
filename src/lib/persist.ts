import { dehydrate, hydrate, type DehydratedState } from '@tanstack/react-query'
import { createStore, del, get, set } from 'idb-keyval'
import { env } from './env'
import { queryClient } from './query-client'

/**
 * Last-seen data on this device (§12): the app opens instantly, and offline, with
 * what it showed last time, then refreshes in the background.
 *
 * - Only the signed-in owner's own gym is saved, never admin or member-card data.
 * - Wiped on sign-out, and dropped when it belongs to a different account.
 */

/** Raise this when the shape of cached query data changes. */
const VERSION = 2
const MAX_AGE = 7 * 24 * 60 * 60_000
const SAVE_DELAY = 1_500
const KEY = 'snapshot'

type Snapshot = { version: number; userId: string; state: DehydratedState }
type CachedAuth = { userId: string; profile: { is_super_admin: boolean } } | null

const store = createStore('gymery-cache', 'cache')
let timer: number | undefined
let started = false

/** Same key supabase-js uses for its session. */
export const SESSION_KEY = env.VITE_SUPABASE_URL
  ? `sb-${new URL(env.VITE_SUPABASE_URL).hostname.split('.')[0]}-auth-token`
  : ''

function sessionUserId(): string | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY)
    return raw ? ((JSON.parse(raw) as { user?: { id?: string } }).user?.id ?? null) : null
  } catch {
    return null
  }
}

/** Signed URLs (photos, payment proofs) expire within the hour: never saved. */
function isSaved(key: readonly unknown[]): boolean {
  if (key[0] === 'auth') return true
  return key[0] === 'gym' && key[2] !== 'photos' && key[2] !== 'proof'
}

/** Call before the router starts, so the route guards find the saved login state. */
export async function restoreCache(): Promise<void> {
  try {
    const userId = sessionUserId()
    const snap = await get<Snapshot>(KEY, store)
    if (!snap) return
    if (snap.version !== VERSION || !userId || snap.userId !== userId) {
      await del(KEY, store)
      return
    }
    const oldest = Date.now() - MAX_AGE
    hydrate(queryClient, {
      ...snap.state,
      queries: snap.state.queries.filter((q) => q.state.dataUpdatedAt > oldest),
    })
  } catch (err) {
    console.warn('restore cache', err)
  }
}

async function save() {
  window.clearTimeout(timer)
  timer = undefined
  const auth = queryClient.getQueryData<CachedAuth>(['auth', 'state'])
  // Nothing is kept on the founder's device: it also holds the customer list.
  if (!auth || auth.profile.is_super_admin) return
  const state = dehydrate(queryClient, {
    shouldDehydrateMutation: () => false,
    // Not by status: a failed refresh while offline must not drop the data we have.
    shouldDehydrateQuery: (q) => q.state.data !== undefined && isSaved(q.queryKey),
  })
  const queries = state.queries.map(({ promise: _promise, ...q }) => ({
    ...q,
    state: {
      ...q.state,
      status: 'success' as const,
      fetchStatus: 'idle' as const,
      error: null,
      fetchFailureCount: 0,
      fetchFailureReason: null,
    },
  }))
  try {
    const snap: Snapshot = {
      version: VERSION,
      userId: auth.userId,
      state: { mutations: [], queries },
    }
    await set(KEY, snap, store)
  } catch (err) {
    console.warn('save cache', err)
  }
}

/** Saves shortly after data changes, and at once when the app goes to the background. */
export function startSavingCache() {
  if (started) return
  started = true
  queryClient.getQueryCache().subscribe((event) => {
    if (event.type !== 'updated' || event.action.type !== 'success') return
    if (isSaved(event.query.queryKey)) timer ??= window.setTimeout(() => void save(), SAVE_DELAY)
  })
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && timer !== undefined) void save()
  })
}

/**
 * Sign-out: removes every saved copy of the gym's data from this device. Items
 * still waiting to sync are kept (they are the only copy) and go out at the next sign-in.
 */
export async function wipeCache(): Promise<void> {
  window.clearTimeout(timer)
  timer = undefined
  queryClient.clear()
  try {
    await del(KEY, store)
    const { offlineDb } = await import('@/offline/db')
    await offlineDb.members.clear()
  } catch (err) {
    console.warn('wipe cache', err)
  }
}
