// Gymery · admin-create-gym (CLAUDE.md §2 onboarding steps 4–6, §11)
//
// Super admin only. Creates the owner's auth user with a random temporary
// password (must_change_password = true), the gym row, default plans and
// message templates, logs the action and returns the credentials ONCE.
//
// Self-contained on purpose: it can be pasted into the Supabase dashboard
// (Edge Functions → Deploy a new function → Via editor) without the CLI.
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase.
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

/** 03001234567 / 923001234567 / +92 300 1234567 → +923001234567 */
function toStoragePhonePK(input: string): string | null {
  const digits = input.replace(/\D/g, '')
  if (/^03\d{9}$/.test(digits)) return `+92${digits.slice(1)}`
  if (/^923\d{9}$/.test(digits)) return `+${digits}`
  return null
}

const optionalText = z
  .string()
  .trim()
  .max(200)
  .optional()
  .transform((v) => (v ? v : null))

const pkPhone = z.string().transform((v, ctx) => {
  const phone = toStoragePhonePK(v)
  if (!phone) {
    ctx.addIssue({ code: 'custom', message: 'phone_invalid' })
    return z.NEVER
  }
  return phone
})

const Input = z.object({
  gym_name: z.string().trim().min(2).max(80),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/),
  city: optionalText,
  address: optionalText,
  gym_phone: z.union([pkPhone, z.literal('').transform(() => null)]).optional(),
  owner_name: z.string().trim().min(2).max(80),
  owner_email: z.email().trim().toLowerCase(),
  owner_phone: pkPhone,
  plan_tier: z.enum(['starter', 'growth', 'pro']),
  subscription_end: z.iso.date(),
})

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

  // ---- validate
  let body: unknown
  try {
    body = await req.json()
  } catch {
    return json(400, { error: 'invalid_json' })
  }
  const parsed = Input.safeParse(body)
  if (!parsed.success) {
    return json(400, { error: 'invalid_input', issues: z.flattenError(parsed.error).fieldErrors })
  }
  const input = parsed.data

  const { data: slugTaken } = await admin
    .from('gyms')
    .select('id')
    .eq('slug', input.slug)
    .maybeSingle()
  if (slugTaken) return json(409, { error: 'slug_taken' })

  // ---- owner login
  const tempPassword = generateTempPassword()
  const { data: created, error: userError } = await admin.auth.admin.createUser({
    email: input.owner_email,
    password: tempPassword,
    email_confirm: true,
    user_metadata: { full_name: input.owner_name, phone: input.owner_phone },
  })
  if (userError || !created.user) {
    const taken = /already|registered|exists/i.test(userError?.message ?? '')
    return json(taken ? 409 : 500, {
      error: taken ? 'email_taken' : 'create_user_failed',
      message: userError?.message,
    })
  }
  const ownerId = created.user.id

  // Undo the login if anything after this point fails, so a retry starts clean.
  const rollback = async (error: string, message?: string) => {
    await admin.from('gyms').delete().eq('owner_id', ownerId)
    await admin.auth.admin.deleteUser(ownerId)
    return json(500, { error, message })
  }

  // profiles row is created by the handle_new_user trigger
  const { error: profileError } = await admin.from('profiles').upsert({
    id: ownerId,
    full_name: input.owner_name,
    phone: input.owner_phone,
    must_change_password: true,
  })
  if (profileError) return rollback('profile_failed', profileError.message)

  const { data: prefix, error: prefixError } = await admin.rpc('gen_receipt_prefix', {
    p_name: input.gym_name,
  })
  if (prefixError) return rollback('prefix_failed', prefixError.message)

  const gymPhone = input.gym_phone ?? input.owner_phone
  const { data: gym, error: gymError } = await admin
    .from('gyms')
    .insert({
      owner_id: ownerId,
      name: input.gym_name,
      slug: input.slug,
      city: input.city,
      address: input.address,
      phone: gymPhone,
      whatsapp_phone: gymPhone,
      receipt_prefix: prefix,
      plan_tier: input.plan_tier,
      subscription_end: input.subscription_end,
    })
    .select('id')
    .single()
  if (gymError || !gym) {
    if (gymError?.code === '23505') {
      await admin.auth.admin.deleteUser(ownerId)
      return json(409, { error: 'slug_taken' })
    }
    return rollback('gym_failed', gymError?.message)
  }

  const { error: seedError } = await admin.rpc('seed_gym_defaults', { p_gym_id: gym.id })
  if (seedError) return rollback('seed_failed', seedError.message)

  await admin.from('admin_actions').insert({
    actor_id: caller.user.id,
    gym_id: gym.id,
    action: 'create_gym',
    details: { slug: input.slug, owner_email: input.owner_email, plan_tier: input.plan_tier },
  })

  return json(200, {
    gym_id: gym.id,
    email: input.owner_email,
    temp_password: tempPassword,
    owner_name: input.owner_name,
    owner_phone: input.owner_phone,
  })
})
