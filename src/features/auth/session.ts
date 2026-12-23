import { queryOptions } from '@tanstack/react-query'
import { redirect } from 'react-router'
import i18n, { hasSavedLanguage, LANGUAGES, type Language } from '@/lib/i18n'
import { SESSION_KEY, wipeCache } from '@/lib/persist'
import { queryClient } from '@/lib/query-client'
import { supabase } from '@/lib/supabase'
import type { Tables } from '@/types/database'

export type Profile = Tables<'profiles'>
export type Gym = Tables<'gyms'>

export type AuthState = {
  userId: string
  email: string
  profile: Profile
  /** The gym this owner runs. Null for the super admin. */
  gym: Gym | null
}

async function loadAuthState(): Promise<AuthState | null> {
  const { data, error } = await supabase.auth.getSession()
  // A token that could not be refreshed on a dead connection is not a sign-out.
  if (error) throw error
  const user = data.session?.user
  if (!user) return null

  const [profileRes, gymRes] = await Promise.all([
    supabase.from('profiles').select('*').eq('id', user.id).single(),
    supabase.from('gyms').select('*').eq('owner_id', user.id).maybeSingle(),
  ])
  if (profileRes.error) throw profileRes.error
  if (gymRes.error) throw gymRes.error

  // A new phone opens in the language this owner used before; a choice made here wins.
  if (!hasSavedLanguage() && profileRes.data.language !== i18n.language)
    await i18n.changeLanguage(profileRes.data.language)

  return { userId: user.id, email: user.email ?? '', profile: profileRes.data, gym: gymRes.data }
}

export const authKeys = { state: ['auth', 'state'] as const }

export const authStateQuery = queryOptions({
  queryKey: authKeys.state,
  queryFn: loadAuthState,
  staleTime: 60_000,
})

/**
 * Saved state first (instant, works offline). When it is old, checks the server in
 * the background and re-runs the guards if this user now belongs somewhere else.
 */
export function getAuthState(): Promise<AuthState | null> {
  const saved = queryClient.getQueryState<AuthState | null>(authKeys.state)
  if (saved?.data && Date.now() - saved.dataUpdatedAt > 60_000) void recheckAuthState(saved.data)
  return queryClient.ensureQueryData(authStateQuery)
}

let rechecking = false
async function recheckAuthState(before: AuthState) {
  if (rechecking || !navigator.onLine) return
  rechecking = true
  try {
    const now = await refreshAuthState()
    if (homePath(now) !== homePath(before)) (await import('@/router')).rerunGuards()
  } catch (err) {
    console.warn('auth refresh', err)
  } finally {
    rechecking = false
  }
}

/** Re-reads the session, profile and gym (after sign-in, password change …). */
export const refreshAuthState = () => queryClient.fetchQuery({ ...authStateQuery, staleTime: 0 })

// Keep the cached state in step with Supabase Auth. Supabase warns against
// awaiting its own calls inside this callback, so the refetch is deferred.
supabase.auth.onAuthStateChange((event) => {
  if (event === 'SIGNED_OUT') {
    void wipeCache()
    return
  }
  if (event === 'SIGNED_IN' || event === 'USER_UPDATED') {
    setTimeout(() => void queryClient.invalidateQueries({ queryKey: authKeys.state }), 0)
  }
})

// Language is chosen on the device and saved on the profile (§6.7).
i18n.on('languageChanged', (lang) => {
  const state = queryClient.getQueryData<AuthState | null>(authKeys.state)
  if (!state || state.profile.language === lang) return
  if (!(LANGUAGES as readonly string[]).includes(lang)) return
  queryClient.setQueryData<AuthState>(authKeys.state, {
    ...state,
    profile: { ...state.profile, language: lang as Language },
  })
  // `.then` is what sends it: a Supabase query does nothing until it is awaited.
  supabase
    .from('profiles')
    .update({ language: lang as Language })
    .eq('id', state.userId)
    .then(({ error }) => {
      if (error) console.warn('language not saved', error)
    })
})

export async function signOut() {
  sessionStorage.removeItem('gymery.supportGym')
  const { error } = await supabase.auth.signOut()
  // Offline, supabase-js keeps the session: remove it here so the device is signed out.
  if (error) localStorage.removeItem(SESSION_KEY)
  await wipeCache()
}

// ---------------------------------------------------------------- routing

/** Where a signed-in user belongs (§11 route guards). */
export function homePath(state: AuthState | null): string {
  if (!state) return '/login'
  if (state.profile.must_change_password) return '/change-password'
  if (state.profile.is_super_admin) return '/admin'
  if (!state.gym) return '/no-gym'
  if (!state.gym.setup_done) return '/setup'
  return '/app'
}

// ---------------------------------------------------------------- loaders

export async function rootLoader() {
  throw redirect(homePath(await getAuthState()))
}

/** Login / forgot: signed-in users go straight to their home. */
export async function guestLoader() {
  const state = await getAuthState()
  if (state) throw redirect(homePath(state))
  return null
}

export async function signedInLoader() {
  const state = await getAuthState()
  if (!state) throw redirect('/login')
  return state
}

export async function changePasswordLoader() {
  const state = await signedInLoader()
  if (!state.profile.must_change_password) throw redirect(homePath(state))
  return state
}

export async function adminLoader() {
  const state = await getAuthState()
  if (!state || state.profile.must_change_password || !state.profile.is_super_admin) {
    throw redirect(homePath(state))
  }
  return state
}

// The admin panel shows when each gym last used Gymery. Written at most every 10 min.
let lastTouch = 0
function touchLastActive(gymId: string) {
  if (Date.now() - lastTouch < 10 * 60_000) return
  lastTouch = Date.now()
  void supabase
    .from('gyms')
    .update({ last_active_at: new Date().toISOString() })
    .eq('id', gymId)
    .then(({ error }) => {
      // read-only gyms refuse writes; that is expected
      if (error && error.code !== '42501') console.warn('last_active_at', error.message)
    })
}

// ---------------------------------------------------------------- support mode
// The super admin can open a gym "as its owner" (§7.3). Read-only in the UI,
// logged in admin_actions. The chosen gym lives in sessionStorage (this tab only).

const SUPPORT_KEY = 'gymery.supportGym'

export const supportGymQuery = (gymId: string) =>
  queryOptions({
    queryKey: ['support', gymId] as const,
    queryFn: async () => {
      const { data, error } = await supabase.from('gyms').select('*').eq('id', gymId).maybeSingle()
      if (error) throw error
      return data
    },
    staleTime: 60_000,
  })

export async function startSupport(gymId: string) {
  const { error } = await supabase.rpc('admin_support_view', { p_gym_id: gymId })
  if (error) throw error
  sessionStorage.setItem(SUPPORT_KEY, gymId)
}

export function stopSupport() {
  sessionStorage.removeItem(SUPPORT_KEY)
}

export type OwnerContext = AuthState & { gym: Gym; support: boolean }

export async function ownerLoader(): Promise<OwnerContext> {
  const state = await getAuthState()
  if (state?.profile.is_super_admin && !state.profile.must_change_password) {
    const gymId = sessionStorage.getItem(SUPPORT_KEY)
    const gym = gymId ? await queryClient.ensureQueryData(supportGymQuery(gymId)) : null
    if (!gym) {
      stopSupport()
      throw redirect('/admin')
    }
    return { ...state, gym, support: true }
  }
  if (homePath(state) !== '/app') throw redirect(homePath(state))
  const owner = state as AuthState & { gym: Gym }
  touchLastActive(owner.gym.id)
  return { ...owner, support: false }
}

export async function setupLoader(): Promise<OwnerContext> {
  const state = await getAuthState()
  if (homePath(state) !== '/setup') throw redirect(homePath(state))
  const owner = state as AuthState & { gym: Gym }
  touchLastActive(owner.gym.id)
  return { ...owner, support: false }
}

export async function noGymLoader() {
  const state = await getAuthState()
  if (homePath(state) !== '/no-gym') throw redirect(homePath(state))
  return state
}
