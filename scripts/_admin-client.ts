/**
 * Service-role Supabase client for local admin scripts ONLY.
 * Reads .env.local (run scripts with `tsx --env-file=.env.local`).
 * The service role key bypasses RLS: never ship it to the browser, never prefix it with VITE_.
 */
import { createClient } from '@supabase/supabase-js'

export function adminClient() {
  const url = process.env.VITE_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) {
    console.error('Set VITE_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local first.')
    process.exit(1)
  }
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
}

export function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`)
  return i > -1 ? process.argv[i + 1] : undefined
}
