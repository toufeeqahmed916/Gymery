/**
 * Marks an existing auth user as the Gymery super admin (the founder).
 * Create the user first in Supabase Dashboard → Authentication → Add user.
 *
 *   npm run admin:promote -- --email you@example.com
 */
import { adminClient, arg } from './_admin-client.ts'

const email = arg('email')
if (!email) {
  console.error('Usage: npm run admin:promote -- --email you@example.com')
  process.exit(1)
}

const supabase = adminClient()

const { data, error } = await supabase.auth.admin.listUsers({ page: 1, perPage: 1000 })
if (error) throw error
const user = data.users.find((u) => u.email?.toLowerCase() === email.toLowerCase())
if (!user) {
  console.error(`No auth user with email ${email}. Add it in Dashboard → Authentication first.`)
  process.exit(1)
}

const { error: upErr } = await supabase
  .from('profiles')
  .upsert({ id: user.id, is_super_admin: true, must_change_password: false })
if (upErr) throw upErr

console.log(`✓ ${email} is now super admin.`)
