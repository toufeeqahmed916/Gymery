/**
 * Creates (or resets) the demo gym the founder shows to prospects (CLAUDE.md §2 step 2).
 * Needs in .env.local: DEMO_OWNER_EMAIL, DEMO_OWNER_PASSWORD (you choose them).
 *
 *   npm run demo:setup
 *
 * Safe to re-run: it reuses the demo user + gym and re-seeds the sample data.
 */
import { adminClient } from './_admin-client.ts'

const email = process.env.DEMO_OWNER_EMAIL
const password = process.env.DEMO_OWNER_PASSWORD
if (!email || !password) {
  console.error('Set DEMO_OWNER_EMAIL and DEMO_OWNER_PASSWORD in .env.local first.')
  process.exit(1)
}

const supabase = adminClient()

// 1. demo owner login
const { data: list, error: listErr } = await supabase.auth.admin.listUsers({
  page: 1,
  perPage: 1000,
})
if (listErr) throw listErr
let userId = list.users.find((u) => u.email?.toLowerCase() === email.toLowerCase())?.id
if (!userId) {
  const { data, error } = await supabase.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: 'Demo Owner' },
  })
  if (error) throw error
  userId = data.user.id
  console.log(`✓ created demo login ${email}`)
} else {
  // Prospects get this login, so it must never be the founder's own (it would open /admin),
  // nor a customer's (each login owns one gym).
  const [{ data: profile, error: pErr }, { data: owned, error: gErr }] = await Promise.all([
    supabase.from('profiles').select('is_super_admin').eq('id', userId).maybeSingle(),
    supabase.from('gyms').select('is_demo').eq('owner_id', userId).maybeSingle(),
  ])
  if (pErr) throw pErr
  if (gErr) throw gErr
  if (profile?.is_super_admin || (owned && !owned.is_demo)) {
    console.error(
      profile?.is_super_admin
        ? 'DEMO_OWNER_EMAIL is your admin login. Use a different email, e.g. demo@gymery.test'
        : 'DEMO_OWNER_EMAIL already owns a real gym. Use a different email, e.g. demo@gymery.test',
    )
    process.exit(1)
  }
  // Prospects share this login: put the password back in case one of them changed it.
  const { error } = await supabase.auth.admin.updateUserById(userId, { password })
  if (error) throw error
  console.log(`• demo login ${email} already exists (password reset to the one in .env.local)`)
}
await supabase
  .from('profiles')
  .upsert({ id: userId, full_name: 'Demo Owner', must_change_password: false })

// 2. demo gym
const tenYears = new Date(Date.now() + 3650 * 86400000).toISOString().slice(0, 10)
const { data: existing, error: findErr } = await supabase
  .from('gyms')
  .select('id, owner_id')
  .eq('slug', 'demo')
  .maybeSingle()
if (findErr) throw findErr
let gymId = existing?.id as string | undefined
if (!gymId) {
  const { data, error } = await supabase
    .from('gyms')
    .insert({
      owner_id: userId,
      name: 'Gymery Demo Fitness',
      slug: 'demo',
      city: 'Lahore',
      address: 'Main Boulevard, Gulberg',
      phone: '+923000000000',
      receipt_prefix: 'GDF',
      subscription_end: tenYears,
      is_demo: true,
      plan_tier: 'pro',
      timings: { open: '06:00', close: '23:00' },
      weekly_off: [0],
    })
    .select('id')
    .single()
  if (error) throw error
  gymId = data.id as string
  console.log('✓ created demo gym')
} else if (existing && existing.owner_id !== userId) {
  const { error } = await supabase.from('gyms').update({ owner_id: userId }).eq('id', gymId)
  if (error) throw error
  console.log('✓ moved the demo gym to the demo login')
}

// 3. sample data (wipes and re-fills the demo gym only)
const { data: seeded, error: seedErr } = await supabase.rpc('seed_demo_data', { p_gym_id: gymId })
if (seedErr) throw seedErr
console.log(`✓ demo data seeded:`, seeded)
