// Gymery · admin-reset-password (CLAUDE.md §7.3, §11)
//
// Super admin only. Gives a gym owner a new random temporary password and
// sets must_change_password = true, so they choose their own on next sign-in.
// Returns the credentials ONCE for the "Send on WhatsApp" button.
//
// Self-contained on purpose: it can be pasted into the Supabase dashboard
// (Edge Functions → Deploy a new function → Via editor) without the CLI.
import { createClient } from 'jsr:@supabase/supabase-js@2'
import { z } from 'npm:zod@4'

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  })

// 12 chars, no ambiguous characters (0/O, 1/l/I), at least one upper, lower and digit.
const UPPER = 'ABCDEFGHJKMNPQRSTUVWXYZ'
const LOWER = 'abcdefghjkmnpqrstuvwxyz'
const DIGITS = '23456789'
const ALPHABET = UPPER + LOWER + DIGITS

function randomChar(set: string): string {
  const limit = 256 - (256 % set.length)
  const buf = new Uint8Array(1)
  for (;;) {
    crypto.getRandomValues(buf)
    if (buf[0] < limit) return set[buf[0] % set.length]
  }
}

function generateTempPassword(length = 12): string {
  for (;;) {
    const pw = Array.from({ length }, () => randomChar(ALPHABET)).join('')
    if (/[A-Z]/.test(pw) && /[a-z]/.test(pw) && /[2-9]/.test(pw)) return pw
  }
}

const Input = z.object({ gym_id: z.uuid() })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' })

  const admin = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  )

  // ---- caller must be the super admin
  const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '')
  if (!token) return json(401, { error: 'not_signed_in' })
  const { data: caller } = await admin.auth.getUser(token)
  if (!caller.user) return json(401, { error: 'not_signed_in' })
  const { data: callerProfile } = await admin
    .from('profiles')
    .select('is_super_admin')
    .eq('id', caller.user.id)
    .single()
  if (!callerProfile?.is_super_admin) return json(403, { error: 'super_admin_only' })

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return json(400, { error: 'invalid_json' })
  }
  const parsed = Input.safeParse(body)
  if (!parsed.success) return json(400, { error: 'invalid_input' })

  const { data: gym } = await admin
    .from('gyms')
    .select('id, owner_id, name')
    .eq('id', parsed.data.gym_id)
    .maybeSingle()
  if (!gym) return json(404, { error: 'gym_not_found' })

  const tempPassword = generateTempPassword()
  const { data: updated, error: updateError } = await admin.auth.admin.updateUserById(
    gym.owner_id,
    { password: tempPassword },
  )
  if (updateError || !updated.user) {
    return json(500, { error: 'reset_failed', message: updateError?.message })
  }

  const { data: profile } = await admin
    .from('profiles')
    .update({ must_change_password: true })
    .eq('id', gym.owner_id)
    .select('full_name, phone')
    .single()

  await admin.from('admin_actions').insert({
    actor_id: caller.user.id,
    gym_id: gym.id,
    action: 'reset_password',
    details: {},
  })

  return json(200, {
    email: updated.user.email,
    temp_password: tempPassword,
    owner_name: profile?.full_name ?? null,
    owner_phone: profile?.phone ?? null,
  })
})
