import { createClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database'
import { env } from './env'

// Anon key only. The service role key must never reach the client (CLAUDE.md §11).
const url = env.VITE_SUPABASE_URL
const anonKey = env.VITE_SUPABASE_ANON_KEY

if (!url || !anonKey) {
  throw new Error(
    'Missing VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY — copy .env.example to .env.local',
  )
}

export const supabase = createClient<Database>(url, anonKey, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  // TanStack Query already retries; doubling up would keep offline pages loading for 7 s.
  db: { retry: false },
})

/** Edge Function base URL (`/functions/v1/<name>`). */
export const FUNCTIONS_URL = `${url}/functions/v1`
