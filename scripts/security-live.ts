/**
 * Checks the real Supabase project from the outside, as a stranger with only the public key.
 *
 *   npm run security:live
 *
 * Read-only: it never signs in, never signs up and never writes. Uses only the public
 * URL + anon key from .env.local (the same two values every visitor's browser gets).
 */
const url = process.env.VITE_SUPABASE_URL
const key = process.env.VITE_SUPABASE_ANON_KEY
if (!url || !key) {
  console.error('Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env.local first.')
  process.exit(1)
}

const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }
const call = (path: string, init: RequestInit = {}) =>
  fetch(url + path, {
    ...init,
    headers: { ...headers, ...(init.headers as Record<string, string> | undefined) },
    signal: AbortSignal.timeout(15_000),
  })
const post = (path: string, body: unknown, extra?: Record<string, string>) =>
  call(path, { method: 'POST', body: JSON.stringify(body), headers: extra })

let failed = 0
async function check(name: string, run: () => Promise<string | true>) {
  let result: string | true
  try {
    result = await run()
  } catch (err) {
    result = `could not check: ${(err as Error).message}`
  }
  if (result !== true) failed++
  console.log(result === true ? `  ✓ ${name}` : `  ✗ ${name} — ${result}`)
}

const TABLES = [
  ...[
    'gyms',
    'profiles',
    'platform_payments',
    'client_requests',
    'admin_actions',
    'receipt_counters',
    'trainers',
  ],
  ...['plans', 'addons', 'members', 'memberships', 'freezes', 'invoices', 'payments', 'checkins'],
  ...['leads', 'message_templates', 'message_queue', 'pt_packages', 'pt_sales', 'pt_sessions'],
  ...['workout_plans', 'diet_plans', 'measurements', 'expenses', 'v_member_status', 'v_dues'],
]

console.log('A stranger with the public key')
await check(`cannot read any of ${TABLES.length} tables and views`, async () => {
  const open: string[] = []
  await Promise.all(
    TABLES.map(async (t) => {
      const res = await call(`/rest/v1/${t}?select=*&limit=1`)
      const code = ((await res.json().catch(() => ({}))) as { code?: string }).code
      // 42501 = permission denied. PGRST205 = table missing: a migration was not run.
      if (code !== '42501') open.push(`${t} (HTTP ${res.status} ${code ?? ''})`)
    }),
  )
  return open.length === 0 || open.join(', ')
})

const RPCS: [string, Record<string, unknown>][] = [
  ['get_member_card', { p_token: 'x'.repeat(32) }],
  ['admin_list_gyms', {}],
  ['admin_platform_stats', {}],
  ['admin_open_own_gym', {}],
  ['v_today_dashboard', {}],
]
await check('cannot call database functions', async () => {
  const open: string[] = []
  await Promise.all(
    RPCS.map(async ([name, args]) => {
      const res = await post(`/rest/v1/rpc/${name}`, args)
      const code = ((await res.json().catch(() => ({}))) as { code?: string }).code
      if (code !== '42501') open.push(`${name} (HTTP ${res.status} ${code ?? ''})`)
    }),
  )
  return open.length === 0 || open.join(', ')
})

await check('cannot sign up (public sign-ups are off)', async () => {
  const res = await call('/auth/v1/settings')
  const s = (await res.json()) as {
    disable_signup?: boolean
    external?: Record<string, boolean>
  }
  if (!s.disable_signup) return 'turn OFF "Allow new users to sign up" in Supabase → Authentication'
  const social = Object.entries(s.external ?? {})
    .filter(([name, on]) => on && name !== 'email')
    .map(([name]) => name)
  return social.length === 0 || `other sign-in methods are on: ${social.join(', ')}`
})

await check('cannot list private files', async () => {
  const open: string[] = []
  for (const bucket of ['member-photos', 'payment-proofs', 'expense-receipts', 'logos']) {
    const res = await post(`/storage/v1/object/list/${bucket}`, { prefix: '', limit: 5 })
    const body: unknown = await res.json().catch(() => null)
    if (Array.isArray(body) && body.length > 0) open.push(bucket)
  }
  return open.length === 0 || open.join(', ')
})

console.log('Server functions')
for (const name of ['admin-create-gym', 'admin-reset-password']) {
  await check(`${name} refuses a stranger`, async () => {
    const res = await post(`/functions/v1/${name}`, {})
    return res.status === 401 || res.status === 403 || `HTTP ${res.status}`
  })
}
await check('member-card gives nothing for a made-up link', async () => {
  const res = await post('/functions/v1/member-card', { token: 'A'.repeat(32) })
  return res.status === 404 || `HTTP ${res.status}`
})

console.log(failed === 0 ? '\nAll live checks passed.' : `\n${failed} check(s) need attention.`)
process.exitCode = failed === 0 ? 0 : 1
