// Gymery · member-card (CLAUDE.md §7.4, §10)
//
// Public. The member card page (/m/:token) posts { token } here. The function
// calls get_member_card(token) with the service role (anon has no access to it)
// and returns only the safe fields, plus a short-lived signed URL for the
// member photo. No Supabase session is ever created for a member.
//
// Self-contained on purpose: it can be pasted into the Supabase dashboard
// (Edge Functions → Deploy a new function → Via editor) without the CLI.
import { createClient } from 'jsr:@supabase/supabase-js@2'

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const json = (status: number, body: unknown, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      ...CORS,
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      'X-Robots-Tag': 'noindex, nofollow',
      ...extra,
    },
  })

// ---- rate limit: per IP, sliding one-minute window, kept in this instance's memory.
// Good enough on the free plan: a guessing bot is slowed down, and tokens are
// 24+ random characters, so guessing is hopeless anyway.
const WINDOW_MS = 60_000
const MAX_PER_WINDOW = 30
const hits = new Map<string, number[]>()

function limited(ip: string): boolean {
  const now = Date.now()
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS)
  recent.push(now)
  hits.set(ip, recent)
  if (hits.size > 5000) {
    for (const [key, list] of hits) {
      if (list.every((t) => now - t >= WINDOW_MS)) hits.delete(key)
    }
  }
  return recent.length > MAX_PER_WINDOW
}

const TOKEN = /^[A-Za-z0-9_-]{24,128}$/

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' })

  const ip =
    req.headers.get('cf-connecting-ip') ??
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    'unknown'
  if (limited(ip)) return json(429, { error: 'too_many_requests' }, { 'Retry-After': '60' })

  let token: unknown
  try {
    token = ((await req.json()) as { token?: unknown }).token
  } catch {
    return json(400, { error: 'invalid_json' })
  }
  if (typeof token !== 'string' || !TOKEN.test(token)) return json(404, { error: 'not_found' })

  const admin = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  )

  const { data, error } = await admin.rpc('get_member_card', { p_token: token })
  if (error) {
    console.error('get_member_card', error)
    return json(500, { error: 'server_error' })
  }
  if (!data) return json(404, { error: 'not_found' })

  // member photos live in a private bucket: hand out a 1-hour signed URL instead of the path
  const card = data as { member: { photo_url: string | null } }
  const path = card.member.photo_url
  card.member.photo_url = null
  if (path) {
    const { data: signed } = await admin.storage
      .from('member-photos')
      .createSignedUrl(path, 60 * 60)
    card.member.photo_url = signed?.signedUrl ?? null
  }

  return json(200, card)
})
