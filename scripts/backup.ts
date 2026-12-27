/**
 * Weekly backup for the Supabase free plan (no automatic backups — CLAUDE.md §4).
 * Exports every Gymery table as JSON into backups/YYYY-MM-DD/. No Docker needed.
 *
 *   npm run backup
 *
 * Keep the backups folder somewhere safe (it is git-ignored: it holds member data).
 * Storage files (logos, photos, screenshots) are not included; download buckets
 * from the dashboard occasionally if you need them.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { adminClient } from './_admin-client.ts'

const TABLES = [
  'profiles',
  'gyms',
  'platform_payments',
  'client_requests',
  'admin_actions',
  'trainers',
  'plans',
  'members',
  'memberships',
  'freezes',
  'invoices',
  'payments',
  'receipt_counters',
  'checkins',
  'leads',
  'message_templates',
  'message_queue',
  'addons',
  'pt_packages',
  'pt_sales',
  'pt_sessions',
  'workout_plans',
  'diet_plans',
  'measurements',
  'expenses',
] as const

const PAGE = 1000
const supabase = adminClient()
const dir = join(process.cwd(), 'backups', new Date().toISOString().slice(0, 10))
mkdirSync(dir, { recursive: true })

let total = 0
for (const table of TABLES) {
  const all: unknown[] = []
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from(table)
      .select('*')
      .range(from, from + PAGE - 1)
    if (error) throw new Error(`${table}: ${error.message}`)
    all.push(...data)
    if (data.length < PAGE) break
  }
  writeFileSync(join(dir, `${table}.json`), JSON.stringify(all, null, 1))
  total += all.length
  console.log(`  ${table.padEnd(18)} ${all.length}`)
}
console.log(`✓ ${total} rows backed up to ${dir}`)
