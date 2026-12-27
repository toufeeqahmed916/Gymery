/**
 * Weekly backup for the Supabase free plan (no automatic backups — CLAUDE.md §4). Read-only.
 *
 *   npm run backup
 *
 * backups/YYYY-MM-DD/   every table as JSON, plus the login emails (never passwords)
 * backups/files/        photos, logos and payment screenshots; only new or changed ones download
 *
 * Copy the whole backups folder somewhere safe (it is git-ignored: it holds member data).
 */
import { existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve, sep } from 'node:path'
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
const PARALLEL = 5
const supabase = adminClient()
const root = join(process.cwd(), 'backups')
const dir = join(root, new Date().toISOString().slice(0, 10))
const filesDir = join(root, 'files')
mkdirSync(dir, { recursive: true })

const save = (name: string, rows: unknown[]) => {
  writeFileSync(join(dir, `${name}.json`), JSON.stringify(rows, null, 1))
  console.log(`  ${name.padEnd(18)} ${rows.length}`)
}

async function backupTables(): Promise<number> {
  let total = 0
  for (const table of TABLES) {
    const all: unknown[] = []
    for (let from = 0; ; from += PAGE) {
      // A fixed order, so no row is missed or repeated between pages
      const query = supabase.from(table).select('*')
      const { data, error } = await (
        table === 'receipt_counters' ? query.order('gym_id').order('year') : query.order('id')
      ).range(from, from + PAGE - 1)
      if (error) throw new Error(`${table}: ${error.message}`)
      all.push(...data)
      if (data.length < PAGE) break
    }
    save(table, all)
    total += all.length
  }
  return total
}

/** Who owns which login: needed to connect gyms to owners again after a restore. */
async function backupLogins() {
  const logins: unknown[] = []
  for (let page = 1; ; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: PAGE })
    if (error) throw new Error(`logins: ${error.message}`)
    logins.push(...data.users.map((u) => ({ id: u.id, email: u.email, created_at: u.created_at })))
    if (data.users.length < PAGE) break
  }
  save('logins', logins)
}

type StoredFile = { bucket: string; path: string; size: number; changed: number }

async function listFiles(bucket: string, folder = ''): Promise<StoredFile[]> {
  const found: StoredFile[] = []
  for (let offset = 0; ; offset += PAGE) {
    const { data, error } = await supabase.storage
      .from(bucket)
      .list(folder, { limit: PAGE, offset, sortBy: { column: 'name', order: 'asc' } })
    if (error) throw new Error(`${bucket}/${folder}: ${error.message}`)
    for (const entry of data) {
      const path = folder ? `${folder}/${entry.name}` : entry.name
      if (entry.id === null) found.push(...(await listFiles(bucket, path)))
      else
        found.push({
          bucket,
          path,
          size: Number(entry.metadata?.size ?? -1),
          changed: Date.parse(entry.updated_at ?? '') || 0,
        })
    }
    if (data.length < PAGE) break
  }
  return found
}

/** Where a file is kept on this computer; a strange name can never leave the backup folder. */
function localPath(f: StoredFile): string {
  const target = resolve(filesDir, f.bucket, f.path.replace(/[<>:"|?*\\]/g, '_'))
  if (!target.startsWith(resolve(filesDir) + sep)) throw new Error(`Unsafe file name: ${f.path}`)
  return target
}

async function backupFiles() {
  const { data: buckets, error } = await supabase.storage.listBuckets()
  if (error) throw new Error(`storage: ${error.message}`)
  const files = (await Promise.all(buckets.map((b) => listFiles(b.name)))).flat()
  const wanted = files.filter((f) => {
    const target = localPath(f)
    if (!existsSync(target)) return true
    const have = statSync(target)
    return have.size !== f.size || have.mtimeMs < f.changed
  })

  const failed: string[] = []
  const next = async () => {
    for (let f = wanted.pop(); f; f = wanted.pop()) {
      const { data, error: failure } = await supabase.storage.from(f.bucket).download(f.path)
      if (failure) {
        failed.push(`${f.bucket}/${f.path}: ${failure.message}`)
        continue
      }
      const target = localPath(f)
      mkdirSync(dirname(target), { recursive: true })
      writeFileSync(target, Buffer.from(await data.arrayBuffer()))
    }
  }
  const downloads = wanted.length
  await Promise.all(Array.from({ length: PARALLEL }, next))
  console.log(`  files              ${files.length} (${downloads - failed.length} new or changed)`)
  return failed
}

const total = await backupTables()
await backupLogins()
const failed = await backupFiles()

if (failed.length > 0) {
  console.error(`✗ ${failed.length} files could not be downloaded. Run the backup again.`)
  for (const f of failed) console.error(`  ${f}`)
  process.exit(1)
}
console.log(`✓ ${total} rows and all files backed up to ${root}`)
