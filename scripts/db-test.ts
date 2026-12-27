/**
 * Gymery database test — runs every migration in an embedded Postgres (PGlite)
 * with stand-ins for Supabase's auth / storage schemas and roles, then checks
 * RLS isolation and the business-logic RPCs.
 *
 *   npm run db:test
 *
 * Stand-ins mimic Supabase: roles anon / authenticated / service_role (bypassrls),
 * auth.uid() from request.jwt.claim.sub, permissive default grants on public
 * (so our revokes are really tested). pg_cron is not available here, so the
 * cron migration is skipped; it runs on the hosted project.
 */
import { strict as assert } from 'node:assert'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { nextStart, planEnd } from '../src/lib/cycle.js'

const MIGRATIONS = join(process.cwd(), 'supabase', 'migrations')

const BOOTSTRAP = /* sql */ `
  create role anon nologin noinherit;
  create role authenticated nologin noinherit;
  create role service_role nologin noinherit bypassrls;

  create schema auth;
  create schema extensions;
  create schema storage;
  grant usage on schema public, auth, extensions, storage to anon, authenticated, service_role;

  create table auth.users (
    id uuid primary key default gen_random_uuid(),
    email text unique,
    raw_user_meta_data jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now()
  );
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
  $$;
  grant execute on function auth.uid() to anon, authenticated, service_role;

  create table storage.buckets (
    id text primary key, name text not null, public boolean default false,
    file_size_limit bigint, allowed_mime_types text[]
  );
  create table storage.objects (
    id uuid primary key default gen_random_uuid(),
    bucket_id text references storage.buckets (id),
    name text not null,
    owner uuid default auth.uid(),
    created_at timestamptz default now()
  );
  alter table storage.objects enable row level security;
  create function storage.foldername(name text) returns text[] language sql immutable as $$
    select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1]
  $$;
  grant select, insert, update, delete on storage.objects to authenticated, service_role;
  grant select on storage.buckets to authenticated, service_role;
  grant execute on function storage.foldername(text) to authenticated, service_role;

  -- Supabase's permissive defaults on public, so the migrations' revokes are exercised
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
  alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
`

type Role = 'anon' | 'authenticated' | 'service_role'

let passed = 0
async function test(name: string, fn: () => Promise<void>) {
  try {
    await fn()
    passed++
    console.log(`  ✓ ${name}`)
  } catch (err) {
    console.error(`  ✗ ${name}`)
    throw err
  }
}

async function main() {
  const db = new PGlite({ extensions: { pgcrypto } })
  await db.exec(BOOTSTRAP)

  console.log('Applying migrations')
  for (const file of readdirSync(MIGRATIONS)
    .filter((f) => f.endsWith('.sql'))
    .sort()) {
    if (file.includes('_cron')) {
      console.log(`  - ${file} (skipped: pg_cron runs on hosted Supabase only)`)
      continue
    }
    try {
      await db.exec(readFileSync(join(MIGRATIONS, file), 'utf8'))
      console.log(`  ✓ ${file}`)
    } catch (err) {
      console.error(`  ✗ ${file}`)
      throw err
    }
  }

  /** Run queries as a Supabase role + user, then return to superuser. */
  async function as<T>(role: Role, uid: string | null, fn: () => Promise<T>): Promise<T> {
    await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid ?? ''])
    await db.exec(`set role ${role}`)
    try {
      return await fn()
    } finally {
      await db.exec('reset role')
      await db.query(`select set_config('request.jwt.claim.sub', '', false)`)
    }
  }
  const one = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) =>
    (await db.query<T>(sql, params)).rows[0] as T
  const rows = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) =>
    (await db.query<T>(sql, params)).rows
  const fails = async (sql: string, params: unknown[], pattern: RegExp) => {
    await assert.rejects(db.query(sql, params), (e: Error) => {
      assert.match(e.message, pattern)
      return true
    })
  }

  // ---------------------------------------------------------------- fixtures
  console.log('Fixtures')
  const user = async (email: string) =>
    (await one<{ id: string }>(`insert into auth.users (email) values ($1) returning id`, [email]))
      .id
  const superId = await user('founder@gymery.test')
  const ownerA = await user('a@gym.test')
  const ownerB = await user('b@gym.test')
  const ownerC = await user('c@gym.test')
  await db.query(`update public.profiles set is_super_admin = true where id = $1`, [superId])

  const gym = async (owner: string, name: string, slug: string, endOffset: number) =>
    (
      await one<{ id: string }>(
        `insert into public.gyms (owner_id, name, slug, receipt_prefix, subscription_end)
         values ($1, $2, $3, public.gen_receipt_prefix($2), public.today_pk() + $4::int) returning id`,
        [owner, name, slug, endOffset],
      )
    ).id
  const gymA = await gym(ownerA, 'Iron Fitness Club', 'iron-fitness', 30)
  const gymB = await gym(ownerB, 'Powerhouse', 'powerhouse', 30)
  const gymC = await gym(ownerC, 'Lapsed Gym', 'lapsed-gym', -1)
  for (const g of [gymA, gymB, gymC]) await db.query(`select public.seed_gym_defaults($1)`, [g])
  console.log('  ✓ 3 gyms (C has an ended subscription), defaults seeded')

  const planOf = async (g: string, name: string) =>
    (
      await one<{ id: string }>(`select id from public.plans where gym_id = $1 and name = $2`, [
        g,
        name,
      ])
    ).id
  const monthlyA = await planOf(gymA, 'Monthly')
  const monthlyB = await planOf(gymB, 'Monthly')

  // ---------------------------------------------------------------- tests
  console.log('Utilities')
  await test('receipt prefix from initials / single word', async () => {
    assert.equal(
      (await one<{ p: string }>(`select public.gen_receipt_prefix('Iron Fitness Club') p`)).p,
      'IFC',
    )
    assert.equal(
      (await one<{ p: string }>(`select public.gen_receipt_prefix('Powerhouse') p`)).p,
      'POW',
    )
  })
  await test('card token is ≥ 24 url-safe chars', async () => {
    const { t } = await one<{ t: string }>(`select public.gen_card_token() t`)
    assert.ok(t.length >= 24 && /^[A-Za-z0-9_-]+$/.test(t), t)
  })

  console.log('Owner isolation (RLS)')
  let memberA = ''
  let codeA = ''
  let tokenA = ''
  await test('owner A adds a member to own gym; token + code are server-generated', async () => {
    const m = await as('authenticated', ownerA, () =>
      one<{ id: string; member_code: string; card_token: string }>(
        `insert into public.members (gym_id, full_name, phone, card_token)
         values ($1, 'Ali Raza', '+923001234567', 'weak') returning id, member_code, card_token`,
        [gymA],
      ),
    )
    memberA = m.id
    codeA = m.member_code
    tokenA = m.card_token
    assert.notEqual(m.card_token, 'weak')
    assert.match(m.member_code, /^[A-Z2-9]{6}$/)
  })
  await test('owner A cannot insert into gym B', async () => {
    await as('authenticated', ownerA, () =>
      fails(
        `insert into public.members (gym_id, full_name) values ($1, 'Intruder')`,
        [gymB],
        /row-level security/,
      ),
    )
  })
  let memberB = ''
  await test('owner B sees only their own members', async () => {
    memberB = (
      await as('authenticated', ownerB, () =>
        one<{ id: string }>(
          `insert into public.members (gym_id, full_name) values ($1, 'Sara Khan') returning id`,
          [gymB],
        ),
      )
    ).id
    const seen = await as('authenticated', ownerB, () =>
      rows<{ id: string }>(`select id from public.members`),
    )
    assert.deepEqual(
      seen.map((r) => r.id),
      [memberB],
    )
    const gyms = await as('authenticated', ownerB, () =>
      rows<{ id: string }>(`select id from public.gyms`),
    )
    assert.deepEqual(
      gyms.map((r) => r.id),
      [gymB],
    )
  })
  await test('cannot reference another gym’s member (composite FK)', async () => {
    // as superuser: even code that skips RLS cannot mix two gyms
    await fails(
      `insert into public.invoices (gym_id, member_id, type, amount_due) values ($1, $2, 'other', 500)`,
      [gymA, memberB],
      /foreign key|same_gym/,
    )
  })

  console.log('Memberships & payments')
  let invoiceA = ''
  await test('rpc_add_membership creates membership + invoice (1 calendar month)', async () => {
    const r = await as('authenticated', ownerA, () =>
      one<{ r: { invoice_id: string; start_date: string; end_date: string } }>(
        `select public.rpc_add_membership($1, $2) r`,
        [memberA, monthlyA],
      ),
    )
    invoiceA = r.r.invoice_id
    assert.equal(r.r.end_date, planEnd(r.r.start_date, 30))
    const inv = await one<{ balance: string; status: string }>(
      `select balance, status from public.invoices where id = $1`,
      [invoiceA],
    )
    assert.equal(Number(inv.balance), 3000)
    assert.equal(inv.status, 'pending')
  })
  const pay1 = crypto.randomUUID()
  await test('partial payment → receipt IFC-YYYY-0001, invoice partial', async () => {
    const r = await as('authenticated', ownerA, () =>
      one<{
        r: { payment: { receipt_no: string }; invoice_status: string; invoice_balance: number }
      }>(`select public.rpc_collect_payment($1, $2, 1000, 'cash', $3) r`, [
        pay1,
        memberA,
        invoiceA,
      ]),
    )
    assert.match(r.r.payment.receipt_no, /^IFC-\d{4}-0001$/)
    assert.equal(r.r.invoice_status, 'partial')
    assert.equal(Number(r.r.invoice_balance), 2000)
  })
  await test('replaying the same payment id is idempotent', async () => {
    const r = await as('authenticated', ownerA, () =>
      one<{ r: { replayed: boolean } }>(
        `select public.rpc_collect_payment($1, $2, 1000, 'cash', $3) r`,
        [pay1, memberA, invoiceA],
      ),
    )
    assert.equal(r.r.replayed, true)
    assert.equal(
      (await one<{ n: string }>(`select count(*) n from public.payments`)).n.toString(),
      '1',
    )
  })
  await test('overpaying an invoice is rejected', async () => {
    await as('authenticated', ownerA, () =>
      fails(
        `select public.rpc_collect_payment($1, $2, 99999, 'cash', $3)`,
        [crypto.randomUUID(), memberA, invoiceA],
        /amount_exceeds_balance/,
      ),
    )
  })
  const pay2 = crypto.randomUUID()
  await test('second payment → 0002, invoice paid', async () => {
    const r = await as('authenticated', ownerA, () =>
      one<{ r: { payment: { receipt_no: string }; invoice_status: string } }>(
        `select public.rpc_collect_payment($1, $2, 2000, 'jazzcash', $3) r`,
        [pay2, memberA, invoiceA],
      ),
    )
    assert.match(r.r.payment.receipt_no, /-0002$/)
    assert.equal(r.r.invoice_status, 'paid')
  })
  await test('void restores balance; receipt numbers are never reused', async () => {
    await as('authenticated', ownerA, () =>
      db.query(`select public.rpc_void_payment($1, 'Entered twice')`, [pay2]),
    )
    const inv = await one<{ balance: string; status: string }>(
      `select balance, status from public.invoices where id = $1`,
      [invoiceA],
    )
    assert.equal(Number(inv.balance), 2000)
    assert.equal(inv.status, 'partial')
    const r = await as('authenticated', ownerA, () =>
      one<{ r: { payment: { receipt_no: string } } }>(
        `select public.rpc_collect_payment($1, $2, 2000, 'cash', $3) r`,
        [crypto.randomUUID(), memberA, invoiceA],
      ),
    )
    assert.match(r.r.payment.receipt_no, /-0003$/)
  })
  await test('void needs a reason', async () => {
    await as('authenticated', ownerA, () =>
      fails(`select public.rpc_void_payment($1, '  ')`, [pay1], /void_reason_required/),
    )
  })
  await test('payments cannot be deleted, edited or inserted directly', async () => {
    await as('authenticated', ownerA, async () => {
      await fails(`delete from public.payments where id = $1`, [pay1], /permission denied/)
      await fails(
        `update public.payments set amount = 1 where id = $1`,
        [pay1],
        /permission denied/,
      )
      await fails(
        `insert into public.payments (gym_id, member_id, amount, method, receipt_no) values ($1, $2, 1, 'cash', 'X-1')`,
        [gymA, memberA],
        /permission denied/,
      )
    })
  })
  await test('renewal through rpc_collect_payment starts the day after current end', async () => {
    const before = await one<{ end_date: string }>(
      `select max(end_date)::text end_date from public.memberships where member_id = $1`,
      [memberA],
    )
    const res = await as('authenticated', ownerA, () =>
      one<{
        r: { paid_membership: { start_date: string; end_date: string } | null }
      }>(`select public.rpc_collect_payment($1, $2, 3000, 'easypaisa', null, $3) r`, [
        crypto.randomUUID(),
        memberA,
        monthlyA,
      ]),
    )
    const ms = await rows<{ start_date: string; end_date: string }>(
      `select start_date::text, end_date::text from public.memberships where member_id = $1 order by start_date`,
      [memberA],
    )
    const next = new Date(Date.parse(before.end_date) + 86400000).toISOString().slice(0, 10)
    assert.equal(ms.at(-1)?.start_date, next)
    // the receipt shows the renewed plan's dates, not the current one (1200)
    assert.equal(res.r.paid_membership?.end_date, ms.at(-1)?.end_date)
  })
  await test('owner B cannot see or touch gym A payments', async () => {
    await as('authenticated', ownerB, async () => {
      assert.equal((await rows(`select * from public.payments`)).length, 0)
      await fails(`select public.rpc_void_payment($1, 'x')`, [pay1], /payment_not_found/)
      await fails(
        `select public.rpc_collect_payment($1, $2, 100, 'cash')`,
        [crypto.randomUUID(), memberA],
        /member_not_found/,
      )
      await fails(
        `select public.rpc_add_membership($1, $2)`,
        [memberA, monthlyB],
        /member_not_found/,
      )
      assert.equal(
        (await rows(`select * from public.v_member_status where id = $1`, [memberA])).length,
        0,
      )
    })
  })

  console.log('Check-in, freeze, card token')
  await test('check-in by QR code, second scan is "already"', async () => {
    const r1 = await as('authenticated', ownerA, () =>
      one<{ r: { result: string; streak: number } }>(`select public.rpc_checkin($1) r`, [codeA]),
    )
    assert.equal(r1.r.result, 'checked_in')
    assert.equal(r1.r.streak, 1)
    const r2 = await as('authenticated', ownerA, () =>
      one<{ r: { result: string } }>(`select public.rpc_checkin($1) r`, [codeA.toLowerCase()]),
    )
    assert.equal(r2.r.result, 'already')
  })
  await test('expired member is blocked (owner setting), unknown code is not_found', async () => {
    const r = await as('authenticated', ownerB, () =>
      one<{ r: { result: string } }>(`select public.rpc_checkin(null, $1) r`, [memberB]),
    )
    assert.equal(r.r.result, 'expired')
    const nf = await as('authenticated', ownerB, () =>
      one<{ r: { result: string } }>(`select public.rpc_checkin($1) r`, [codeA]),
    )
    assert.equal(nf.r.result, 'not_found')
  })
  await test('freeze adds days; limit enforced; unfreeze gives them back', async () => {
    const ms = await one<{ id: string; end_date: string; start_date: string }>(
      `select id, end_date::text, start_date::text from public.memberships where member_id = $1 order by start_date limit 1`,
      [memberA],
    )
    await as('authenticated', ownerA, () =>
      db.query(`select public.rpc_freeze($1, $2::date + 1, $2::date + 5, 'Travel')`, [
        ms.id,
        ms.start_date,
      ]),
    )
    const after = await one<{ end_date: string }>(
      `select end_date::text from public.memberships where id = $1`,
      [ms.id],
    )
    assert.equal((Date.parse(after.end_date) - Date.parse(ms.end_date)) / 86400000, 5)
    await as('authenticated', ownerA, () =>
      fails(
        `select public.rpc_freeze($1, $2::date + 10, $2::date + 14)`,
        [ms.id, ms.start_date],
        /freeze_limit_exceeded/,
      ),
    )
    const f = await one<{ id: string }>(`select id from public.freezes where membership_id = $1`, [
      ms.id,
    ])
    await as('authenticated', ownerA, () => db.query(`select public.rpc_unfreeze($1)`, [f.id]))
    const back = await one<{ end_date: string }>(
      `select end_date::text from public.memberships where id = $1`,
      [ms.id],
    )
    assert.equal(back.end_date, ms.end_date)
  })
  await test('freezing after a renewal moves the next plan too, unfreeze moves it back', async () => {
    const plan = await one<{ plan_id: string }>(
      `select plan_id from public.memberships where member_id = $1 limit 1`,
      [memberA],
    )
    const chain = () =>
      rows<{ id: string; s: string; e: string; due: string | null }>(
        `select ms.id, ms.start_date::text s, ms.end_date::text e, i.due_date::text due
           from public.memberships ms
           left join public.invoices i on i.membership_id = ms.id and i.type = 'membership' and i.balance > 0
          where ms.member_id = $1 and ms.status <> 'cancelled' and ms.end_date >= current_date
          order by ms.start_date`,
        [memberA],
      )
    const day = (iso: string, n: number) =>
      new Date(Date.parse(iso) + n * 86400000).toISOString().slice(0, 10)
    await as('authenticated', ownerA, () =>
      db.query(`select public.rpc_add_membership($1, $2)`, [memberA, plan.plan_id]),
    )
    const before = await chain()
    assert.ok(before.length >= 2, 'a current and a next plan')
    const [cur, next] = [before[0]!, before[1]!]
    assert.equal(next.s, day(cur.e, 1))
    const f = await as('authenticated', ownerA, () =>
      one<{ id: string }>(`select id from public.rpc_freeze($1, $2::date, $2::date + 2)`, [
        cur.id,
        cur.e,
      ]),
    )
    const frozen = await chain()
    for (let i = 1; i < frozen.length; i++) {
      assert.equal(frozen[i]!.s, day(frozen[i - 1]!.e, 1), 'no overlap, no gap')
      assert.equal(frozen[i]!.e, day(before[i]!.e, 3), 'full length kept')
    }
    const unpaid = frozen.at(-1)!
    assert.equal(unpaid.due, unpaid.s, 'unpaid fee is due when the plan starts')
    await as('authenticated', ownerA, () => db.query(`select public.rpc_unfreeze($1)`, [f.id]))
    assert.deepEqual(await chain(), before)
    await db.query(`delete from public.invoices where membership_id = $1`, [before.at(-1)!.id])
    await db.query(`delete from public.memberships where id = $1`, [before.at(-1)!.id])
  })
  await test('card token cannot be edited directly; regenerate works', async () => {
    await as('authenticated', ownerA, () =>
      fails(
        `update public.members set card_token = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaa' where id = $1`,
        [memberA],
        /rpc_regenerate_card_token/,
      ),
    )
    const r = await as('authenticated', ownerA, () =>
      one<{ t: string }>(`select public.rpc_regenerate_card_token($1) t`, [memberA]),
    )
    assert.notEqual(r.t, tokenA)
    tokenA = r.t
  })

  console.log('Owner cannot escalate')
  await test('owner cannot make themselves super admin or extend their subscription', async () => {
    await as('authenticated', ownerA, async () => {
      await fails(
        `update public.profiles set is_super_admin = true where id = $1`,
        [ownerA],
        /permission denied/,
      )
      await fails(
        `update public.gyms set subscription_end = '2099-01-01' where id = $1`,
        [gymA],
        /permission denied/,
      )
      await fails(
        `update public.gyms set status = 'active' where id = $1`,
        [gymA],
        /permission denied/,
      )
      await fails(`select public.admin_set_gym_status($1, 'active')`, [gymC], /super_admin_only/)
      await db.query(`update public.gyms set name = 'Iron Fitness Club DHA' where id = $1`, [gymA])
    })
  })
  await test('password-changed flag can be cleared by the owner', async () => {
    await db.query(`update public.profiles set must_change_password = true where id = $1`, [ownerA])
    await as('authenticated', ownerA, () => db.query(`select public.rpc_password_changed()`))
    assert.equal(
      (
        await one<{ f: boolean }>(
          `select must_change_password f from public.profiles where id = $1`,
          [ownerA],
        )
      ).f,
      false,
    )
  })

  console.log('Read-only gym')
  await test('ended subscription: can read, cannot write', async () => {
    await as('authenticated', ownerC, async () => {
      assert.equal((await rows(`select * from public.gyms`)).length, 1)
      assert.ok((await rows(`select * from public.plans`)).length > 0)
      await fails(
        `insert into public.members (gym_id, full_name) values ($1, 'New')`,
        [gymC],
        /row-level security/,
      )
      await fails(`select public.rpc_checkin('ABCDEF')`, [], /gym_read_only/)
    })
  })
  await test('expire_gym_subscriptions flags C; super admin payment reactivates it', async () => {
    assert.equal((await one<{ n: number }>(`select public.expire_gym_subscriptions() n`)).n, 1)
    assert.equal(
      (await one<{ s: string }>(`select status s from public.gyms where id = $1`, [gymC])).s,
      'read_only',
    )
    await as('authenticated', superId, () =>
      db.query(`select public.admin_record_payment($1, 5000, 'jazzcash', 1)`, [gymC]),
    )
    assert.equal(
      (await one<{ s: string }>(`select status s from public.gyms where id = $1`, [gymC])).s,
      'active',
    )
    assert.ok(
      (await rows(`select * from public.admin_actions where gym_id = $1`, [gymC])).length >= 1,
    )
  })

  console.log('Super admin')
  await test('super admin sees and changes nothing inside owners’ gyms', async () => {
    const tables = await rows<{ t: string }>(
      `select c.relname t from pg_class c
         join pg_attribute a on a.attrelid = c.oid and a.attname = 'gym_id'
        where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v')
          and c.relname <> 'admin_actions'
          and has_table_privilege('authenticated', c.oid, 'select')`,
    )
    assert.ok(tables.length >= 20)
    await as('authenticated', superId, async () => {
      for (const { t } of tables) {
        assert.equal((await rows(`select 1 from public.${t}`)).length, 0, `${t} is visible`)
      }
      assert.equal((await rows(`select * from public.gyms`)).length, 0)
      assert.equal((await rows(`select * from public.profiles`)).length, 1)
      const hit = await db.query(`update public.members set full_name = 'x' returning 1`)
      assert.equal(hit.rows.length, 0)
      const i = await one<{ i: unknown }>(
        `select public.insights(public.today_pk() - 30, public.today_pk(), $1) i`,
        [gymA],
      )
      assert.equal(i.i, null)
      await fails(
        `insert into public.members (gym_id, full_name, phone) values ($1, 'X', '+923001111111')`,
        [gymA],
        /row-level security/,
      )
    })
  })
  await test('super admin has one own gym: works fully, not counted as a customer', async () => {
    const before = await as('authenticated', superId, () =>
      one<{ s: Record<string, number> }>(`select public.admin_platform_stats() s`),
    )
    const own = await as('authenticated', superId, async () => {
      const a = await one<{ id: string }>(`select public.admin_open_own_gym() id`)
      const b = await one<{ id: string }>(`select public.admin_open_own_gym() id`)
      assert.equal(a.id, b.id)
      const g = await rows<{ id: string; setup_done: boolean }>(`select * from public.gyms`)
      assert.deepEqual([g.length, g[0]?.id, g[0]?.setup_done], [1, a.id, true])
      const plans = await rows<{ id: string }>(`select id from public.plans order by sort`)
      assert.equal(plans.length, 4)
      await db.query(
        `select public.rpc_add_member(gen_random_uuid(),
           '{"full_name":"Founder Test","phone":"+923005556677"}'::jsonb, $1, public.today_pk())`,
        [plans[0]!.id],
      )
      assert.equal((await rows(`select * from public.members`)).length, 1)
      const list = await rows<{ id: string }>(`select id from public.admin_list_gyms()`)
      assert.ok(list.length === 3 && !list.some((x) => x.id === a.id))
      return a.id
    })
    const after = await as('authenticated', superId, () =>
      one<{ s: Record<string, number> }>(`select public.admin_platform_stats() s`),
    )
    assert.deepEqual(after.s, before.s)
    await as('authenticated', ownerA, async () => {
      assert.equal((await rows(`select 1 from public.members where gym_id = $1`, [own])).length, 0)
    })
  })

  console.log('Anonymous visitor & member card')
  await test('anon has no table or RPC access', async () => {
    await as('anon', null, async () => {
      await fails(`select * from public.members`, [], /permission denied/)
      await fails(`select * from public.gyms`, [], /permission denied/)
      await fails(`select public.rpc_checkin('ABCDEF')`, [], /permission denied/)
      await fails(`select public.get_member_card($1)`, [tokenA], /permission denied/)
      await fails(`select public.my_gym_id()`, [], /permission denied/)
    })
  })
  await test('owners cannot call get_member_card (service role only)', async () => {
    await as('authenticated', ownerA, () =>
      fails(`select public.get_member_card($1)`, [tokenA], /permission denied/),
    )
  })
  await test('member card returns only safe fields', async () => {
    const card = await as('service_role', null, () =>
      one<{
        c: {
          gym: { name: string }
          member: Record<string, unknown>
          receipts: unknown[]
          dues: number
        }
      }>(`select public.get_member_card($1) c`, [tokenA]),
    )
    assert.equal(card.c.gym.name, 'Iron Fitness Club DHA')
    assert.equal(card.c.member.full_name, 'Ali Raza')
    for (const secret of ['phone', 'cnic', 'health_notes', 'card_token', 'id']) {
      assert.ok(!(secret in card.c.member), `member card leaks ${secret}`)
    }
    assert.ok(!JSON.stringify(card.c).includes('+92300'), 'phone leaked somewhere in the card')
    assert.ok(card.c.receipts.length >= 2)
    const none = await as('service_role', null, () =>
      one<{ c: unknown }>(`select public.get_member_card('nope-nope-nope-nope-nope-nope') c`),
    )
    assert.equal(none.c, null)
  })

  console.log('Admin panel (0800)')
  await test('only the super admin can use admin_* functions', async () => {
    await as('authenticated', ownerA, async () => {
      await fails(`select * from public.admin_list_gyms()`, [], /super_admin_only/)
      await fails(`select public.admin_platform_stats()`, [], /super_admin_only/)
      await fails(`select public.admin_open_own_gym()`, [], /super_admin_only/)
      await fails(`select public.admin_set_gym_logo($1, null)`, [gymB], /super_admin_only/)
    })
    await as('anon', null, () =>
      fails(`select * from public.admin_list_gyms()`, [], /permission denied/),
    )
  })
  await test('admin list shows owner emails and member counts', async () => {
    const list = await as('authenticated', superId, () =>
      rows<{ id: string; owner_email: string; members_count: string }>(
        `select id, owner_email, members_count from public.admin_list_gyms()`,
      ),
    )
    const a = list.find((g) => g.id === gymA)
    assert.equal(a?.owner_email, 'a@gym.test')
    assert.ok(Number(a?.members_count) >= 1)
  })
  await test('admin edits a gym; moving the end date re-opens a read-only gym', async () => {
    await db.query(`update public.gyms set status = 'read_only' where id = $1`, [gymB])
    const g = await as('authenticated', superId, () =>
      one<{ status: string; plan_tier: string }>(
        `select status, plan_tier from public.admin_update_gym($1, 'Powerhouse Gym', 'powerhouse',
           'Lahore', null, null, '03001112222', 'growth', public.today_pk() + 60, 'Bilal', '03001112222')`,
        [gymB],
      ),
    )
    assert.equal(g.status, 'active')
    assert.equal(g.plan_tier, 'growth')
    const p = await one<{ full_name: string }>(
      `select full_name from public.profiles where id = $1`,
      [ownerB],
    )
    assert.equal(p.full_name, 'Bilal')
  })
  await test('platform stats; the full export of a gym is gone', async () => {
    const s = await as('authenticated', superId, () =>
      one<{ s: Record<string, number> }>(`select public.admin_platform_stats() s`),
    )
    assert.ok(s.s.gyms_total >= 3 && s.s.mrr > 0, JSON.stringify(s.s))
    await as('authenticated', superId, async () => {
      await fails(`select public.admin_export_gym($1)`, [gymA], /does not exist/)
      await fails(`select public.admin_support_view($1)`, [gymA], /does not exist/)
    })
  })
  await test('client request: waits without a login, Approve sets deal, payment and end date', async () => {
    const add = (slug: string, email: string, months: number | null, amount: number) =>
      as('authenticated', superId, () =>
        one<{ id: string }>(
          `insert into public.client_requests (gym_name, slug, owner_name, owner_email, owner_phone,
             fee_amount, fee_months, method, note)
           values ('Deal Gym', $1, 'Kashif', $2, '+923001112233', $4, $3, 'cash', 'TID 1') returning id`,
          [slug, email, months, amount],
        ),
      )
    const stat = () =>
      as('authenticated', superId, () =>
        one<{ s: Record<string, number> }>(`select public.admin_platform_stats() s`),
      )
    // what admin-create-gym does with the service role
    const approve = async (slug: string, email: string) => {
      const owner = await user(email)
      return as('service_role', null, () =>
        one<{ id: string }>(
          `insert into public.gyms (owner_id, name, slug, receipt_prefix, subscription_end)
           values ($1, 'Deal Gym', $2, 'DG', public.today_pk()) returning id`,
          [owner, slug],
        ),
      )
    }
    const before = await stat()
    const monthly = await add('deal-3m', 'deal3@gym.test', 3, 15000)
    const life = await add('deal-life', 'life@gym.test', null, 20000)
    await as('authenticated', superId, async () => {
      await fails(
        `update public.client_requests set status = 'approved' where id = $1`,
        [monthly.id],
        /row-level security/,
      )
    })
    await assert.rejects(add('deal-again', 'deal3@gym.test', 1, 1), /client_requests_waiting_email/)

    const g = await approve('deal-3m', 'deal3@gym.test')
    const got = await one<Record<string, unknown>>(
      `select g.fee_amount::int a, g.fee_months m, p.amount::int paid, p.note, r.status,
              g.subscription_end = (public.today_pk() + interval '3 months')::date - 1 ok
         from public.gyms g join public.platform_payments p on p.gym_id = g.id
         join public.client_requests r on r.created_gym_id = g.id where g.id = $1`,
      [g.id],
    )
    assert.deepEqual(got, {
      a: 15000,
      m: 3,
      paid: 15000,
      note: 'TID 1',
      status: 'approved',
      ok: true,
    })
    const l = await approve('deal-life', 'life@gym.test')
    const after = await stat()
    assert.equal(after.s.mrr! - before.s.mrr!, 5000) // the one-time fee is not monthly income
    assert.equal(after.s.income_month! - before.s.income_month!, 35000)
    await as('authenticated', superId, async () => {
      await fails(
        `select public.admin_record_payment($1, 100, 'cash', 1)`,
        [l.id],
        /already_lifetime/,
      )
      const next = await one<{ ok: boolean }>(
        `select subscription_end = (public.today_pk() + interval '3 months' + interval '1 month')::date - 1
             or subscription_end > public.today_pk() + 115 ok
           from public.admin_record_payment($1, 6000, 'raast', 1)`,
        [g.id],
      )
      assert.ok(next.ok)
    })
    // the function undoes a failed approval: the client waits again
    await db.query(`delete from public.gyms where id = $1`, [l.id])
    assert.equal(
      (
        await one<{ s: string }>(`select status s from public.client_requests where id = $1`, [
          life.id,
        ])
      ).s,
      'pending',
    )
    await as('authenticated', superId, () =>
      db.query(`update public.client_requests set status = 'rejected' where id = $1`, [life.id]),
    )
    await as('authenticated', ownerA, async () => {
      assert.equal((await rows(`select * from public.client_requests`)).length, 0)
      await fails(
        `insert into public.client_requests (gym_name, slug, owner_name, owner_email, owner_phone, fee_amount)
         values ('Xy', 'xyz', 'Xy', 'x@y.z', '1', 1)`,
        [],
        /row-level security/,
      )
      await fails(`update public.gyms set fee_amount = 1`, [], /permission denied/)
      await fails(
        `select public.admin_record_payment($1, 1, 'cash', 1)`,
        [gymA],
        /super_admin_only/,
      )
    })
    await db.query(`delete from public.gyms where id = $1`, [g.id])
  })
  await test('super admin uploads a logo for any gym; owners still cannot', async () => {
    await as('authenticated', superId, () =>
      db.query(`insert into storage.objects (bucket_id, name) values ('logos', $1)`, [
        `${gymC}/logo.webp`,
      ]),
    )
    const url = `https://abc.supabase.co/storage/v1/object/public/logos/${gymC}/logo.webp`
    await as('authenticated', superId, async () => {
      await db.query(`select public.admin_set_gym_logo($1, $2)`, [gymC, url])
      await fails(
        `select public.admin_set_gym_logo($1, 'https://evil.test/x.webp')`,
        [gymC],
        /gyms_logo_own_gym/,
      )
    })
    assert.equal(
      (await one<{ u: string }>(`select logo_url u from public.gyms where id = $1`, [gymC])).u,
      url,
    )
    await as('authenticated', ownerA, () =>
      fails(
        `insert into storage.objects (bucket_id, name) values ('logos', $1)`,
        [`${gymB}/evil.webp`],
        /row-level security/,
      ),
    )
  })

  console.log('Storage')
  await test('owner uploads only into their own gym folder', async () => {
    await as('authenticated', ownerA, async () => {
      await db.query(`insert into storage.objects (bucket_id, name) values ('member-photos', $1)`, [
        `${gymA}/ali.webp`,
      ])
      await fails(
        `insert into storage.objects (bucket_id, name) values ('member-photos', $1)`,
        [`${gymB}/x.webp`],
        /row-level security/,
      )
    })
    const seenByB = await as('authenticated', ownerB, () => rows(`select * from storage.objects`))
    assert.equal(seenByB.length, 0)
  })

  console.log('Demo gym + dashboard')
  await test('seed_demo_data fills a demo gym; dashboard reads it', async () => {
    const demoOwner = await user('demo@gymery.test')
    const demo = await one<{ id: string }>(
      `insert into public.gyms (owner_id, name, slug, receipt_prefix, subscription_end, is_demo)
       values ($1, 'Gymery Demo Fitness', 'demo', 'GDF', public.today_pk() + 3650, true) returning id`,
      [demoOwner],
    )
    const r = await as('service_role', null, () =>
      one<{ r: { members: number } }>(`select public.seed_demo_data($1) r`, [demo.id]),
    )
    assert.equal(r.r.members, 28)
    const dash = await as('authenticated', demoOwner, () =>
      one<{ d: Record<string, number> }>(`select public.v_today_dashboard() d`),
    )
    assert.ok(dash.d.collected_month > 0, JSON.stringify(dash.d))
    assert.ok(dash.d.expiring > 0 && dash.d.checkins_today > 0, JSON.stringify(dash.d))
    const statuses = await rows<{ status: string; n: string }>(
      `select status, count(*) n from public.members where gym_id = $1 group by status order by status`,
      [demo.id],
    )
    console.log(
      '    demo statuses:',
      statuses.map((s) => `${s.status}=${s.n}`).join(' '),
      '| dashboard:',
      JSON.stringify(dash.d),
    )
    // seeding a non-demo gym is refused
    await as('service_role', null, () =>
      fails(`select public.seed_demo_data($1)`, [gymA], /is_demo/),
    )
  })

  console.log('Members (Phase 4)')
  const newMemberId = '7d4f2a1e-1111-4c4c-9a9a-000000000001'
  await test('add member: membership + admission + split first payment', async () => {
    const r = await as('authenticated', ownerA, () =>
      one<{ r: { member_id: string; receipts: string[]; balance: number; replayed: boolean } }>(
        `select public.rpc_add_member($1, $2::jsonb, $3, null, 0, null, 1000, 2500, 'jazzcash') r`,
        [
          newMemberId,
          JSON.stringify({ full_name: 'Sana Iqbal', phone: '+923211234567' }),
          monthlyA,
        ],
      ),
    )
    assert.equal(r.r.member_id, newMemberId)
    assert.equal(r.r.receipts.length, 2) // admission 1000 + 1500 towards the 3000 membership
    assert.equal(Number(r.r.balance), 1500)
    const m = await one<{ status: string }>(`select status from public.members where id = $1`, [
      newMemberId,
    ])
    assert.equal(m.status, 'active')
  })
  await test('add member is idempotent on the client id', async () => {
    const r = await as('authenticated', ownerA, () =>
      one<{ r: { replayed: boolean } }>(`select public.rpc_add_member($1, $2::jsonb, $3) r`, [
        newMemberId,
        JSON.stringify({ full_name: 'Sana Iqbal' }),
        monthlyA,
      ]),
    )
    assert.equal(r.r.replayed, true)
    const n = await one<{ n: string }>(
      `select count(*) n from public.memberships where member_id = $1`,
      [newMemberId],
    )
    assert.equal(Number(n.n), 1)
  })
  await test('add member refuses another gym’s plan and overpayment', async () => {
    await as('authenticated', ownerB, () =>
      fails(
        `select public.rpc_add_member(gen_random_uuid(), '{"full_name":"X"}'::jsonb, $1)`,
        [monthlyA],
        /plan_not_found/,
      ),
    )
    await as('authenticated', ownerB, () =>
      fails(
        `select public.rpc_add_member(gen_random_uuid(), '{"full_name":"X"}'::jsonb, $1, null, 0, null, 0, 9999)`,
        [monthlyB],
        /amount_exceeds_balance/,
      ),
    )
    // the failed call rolled back completely
    const n = await one<{ n: string }>(
      `select count(*) n from public.members where gym_id = $1 and full_name = 'X'`,
      [gymB],
    )
    assert.equal(Number(n.n), 0)
  })
  await test('read-only gym cannot add members', async () => {
    await db.query(
      `update public.gyms set status = 'read_only', subscription_end = public.today_pk() - 1 where id = $1`,
      [gymC],
    )
    await as('authenticated', ownerC, () =>
      fails(
        `select public.rpc_add_member(gen_random_uuid(), '{"full_name":"Y"}'::jsonb)`,
        [],
        /gym_read_only/,
      ),
    )
  })
  await test('import: register members with current end dates and opening dues', async () => {
    const day = async (offset: number) =>
      (await one<{ d: string }>(`select (public.today_pk() + $1::int)::text d`, [offset])).d
    const input = [
      {
        full_name: 'Imported One',
        phone: '+923331112223',
        plan_id: monthlyA,
        end_date: await day(10),
      },
      { full_name: 'Imported Two', plan_id: monthlyA, end_date: await day(-5), dues: 700 },
      { full_name: 'Imported Three', gender: 'female', join_date: '2025-03-01' },
    ]
    const r = await as('authenticated', ownerA, () =>
      one<{ r: { imported: number; with_plan: number; with_dues: number } }>(
        `select public.rpc_import_members($1::jsonb) r`,
        [JSON.stringify(input)],
      ),
    )
    assert.deepEqual(r.r, { imported: 3, with_plan: 2, with_dues: 1 })
    const st = await rows<{ full_name: string; status: string; dues: string }>(
      `select full_name, status, dues from public.v_member_status where full_name like 'Imported%' order by full_name`,
    )
    assert.deepEqual(
      st.map((s) => [s.status, Number(s.dues)]),
      [
        ['active', 0], // One: ends in 10 days
        ['expired', 0], // Three: no plan
        ['expired', 700], // Two: ended 5 days ago, owes 700
      ],
    )
    // no invoices for already-paid register memberships
    const inv = await one<{ n: string }>(
      `select count(*) n from public.invoices i join public.members m on m.id = i.member_id
        where m.full_name like 'Imported%' and i.type = 'membership'`,
    )
    assert.equal(Number(inv.n), 0)
    // an old join date does not make a just-imported member "inactive" (1100)
    await rows(
      `update public.members set join_date = '2025-03-01' where full_name = 'Imported One'`,
    )
    await rows(
      `select public.refresh_member_status(id) from public.members where full_name = 'Imported One'`,
    )
    const flag = await one<{ is_inactive: boolean }>(
      `select is_inactive from public.members where full_name = 'Imported One'`,
    )
    assert.equal(flag.is_inactive, false)
    // ...but it does once the member has been in Gymery for inactive_days without a check-in
    await rows(
      `update public.members set created_at = now() - interval '30 days' where full_name = 'Imported One'`,
    )
    await rows(
      `select public.refresh_member_status(id) from public.members where full_name = 'Imported One'`,
    )
    const flag2 = await one<{ is_inactive: boolean }>(
      `select is_inactive from public.members where full_name = 'Imported One'`,
    )
    assert.equal(flag2.is_inactive, true)
  })
  await test('import refuses another gym’s plan (all-or-nothing)', async () => {
    await as('authenticated', ownerB, () =>
      fails(
        `select public.rpc_import_members($1::jsonb)`,
        [
          JSON.stringify([
            { full_name: 'Z1' },
            { full_name: 'Z2', plan_id: monthlyA, end_date: '2030-01-01' },
          ]),
        ],
        /plan_not_found/,
      ),
    )
    const n = await one<{ n: string }>(
      `select count(*) n from public.members where full_name like 'Z_'`,
    )
    assert.equal(Number(n.n), 0)
  })
  await test('change plan only while nothing is paid', async () => {
    const quarterlyA = await planOf(gymA, 'Quarterly')
    const fresh = await as('authenticated', ownerA, () =>
      one<{ r: { member_id: string; membership: { membership_id: string } } }>(
        `select public.rpc_add_member(gen_random_uuid(), '{"full_name":"Plan Fix"}'::jsonb, $1) r`,
        [monthlyA],
      ),
    )
    const msId = fresh.r.membership.membership_id
    const r = await as('authenticated', ownerA, () =>
      one<{ r: { start_date: string; end_date: string } }>(
        `select public.rpc_change_plan($1, $2) r`,
        [msId, quarterlyA],
      ),
    )
    const days = await one<{ d: number }>(`select ($1::date - $2::date + 1) d`, [
      r.r.end_date,
      r.r.start_date,
    ])
    assert.equal(days.d, 90)
    const inv = await one<{ amount_due: string }>(
      `select amount_due from public.invoices where membership_id = $1`,
      [msId],
    )
    assert.equal(Number(inv.amount_due), 8000)
    // Sana's membership has payments → refused
    const paid = await one<{ id: string }>(
      `select id from public.memberships where member_id = $1`,
      [newMemberId],
    )
    await as('authenticated', ownerA, () =>
      fails(
        `select public.rpc_change_plan($1, $2)`,
        [paid.id, quarterlyA],
        /membership_has_payments/,
      ),
    )
    // an imported (already paid) membership gets no dues when its plan is fixed (1100)
    const imp = await one<{ id: string }>(
      `select ms.id from public.memberships ms join public.members m on m.id = ms.member_id
        where m.full_name = 'Imported One'`,
    )
    await as('authenticated', ownerA, () =>
      db.query(`select public.rpc_change_plan($1, $2)`, [imp.id, quarterlyA]),
    )
    const impInv = await one<{ n: string }>(
      `select count(*) n from public.invoices where membership_id = $1`,
      [imp.id],
    )
    assert.equal(Number(impInv.n), 0)
  })

  console.log('Messages, Home trend, member card (Phase 7)')
  await test('format_amount: lakh and international grouping', async () => {
    const r = await one<Record<string, string>>(
      `select public.format_amount(248600) a, public.format_amount(3000) b,
              public.format_amount(12345678) c, public.format_amount(500) d,
              public.format_amount(248600, 'international') e, public.format_amount(0) f`,
    )
    assert.deepEqual(r, {
      a: '2,48,600',
      b: '3,000',
      c: '1,23,45,678',
      d: '500',
      e: '248,600',
      f: '0',
    })
  })
  await test('queue: renewal (D-3) + birthday, rendered, no duplicates, {card_link} kept', async () => {
    const m = await as('authenticated', ownerB, () =>
      one<{ id: string }>(
        `insert into public.members (gym_id, full_name, phone, dob)
         values ($1, 'Hamza Ali', '+923331112222', (public.today_pk() - interval '25 years')::date)
         returning id`,
        [gymB],
      ),
    )
    await as('authenticated', ownerB, () =>
      db.query(`select public.rpc_add_membership($1, $2, public.today_pk() - 26)`, [
        m.id,
        monthlyB,
      ]),
    )
    await db.query(
      `update public.memberships set end_date = public.today_pk() + 3 where member_id = $1`,
      [m.id],
    )
    await db.query(
      `update public.message_templates set body = body || ' {card_link}'
        where gym_id = $1 and key = 'birthday' and language = 'en'`,
      [gymB],
    )
    const first = await as('authenticated', ownerB, () =>
      one<{ n: number }>(`select public.rpc_generate_messages() n`),
    )
    const again = await as('authenticated', ownerB, () =>
      one<{ n: number }>(`select public.rpc_generate_messages() n`),
    )
    assert.ok(first.n >= 2, `added ${first.n}`)
    assert.equal(again.n, 0)
    const q = await as('authenticated', ownerB, () =>
      rows<{ reason: string; text: string; status: string }>(
        `select reason, text, status from public.message_queue where member_id = $1 order by reason`,
        [m.id],
      ),
    )
    const renewal = q.find((x) => x.reason === 'renewal')
    const birthday = q.find((x) => x.reason === 'birthday')
    assert.ok(renewal && birthday, JSON.stringify(q))
    assert.match(renewal.text, /Hamza Ali.*Powerhouse.*\(3 days left\).*Rs 3,000/)
    assert.match(birthday.text, /\{card_link\}$/)
    assert.equal(renewal.status, 'pending')
    // owner A never sees gym B's queue; anon cannot generate
    const seenByA = await as('authenticated', ownerA, () =>
      rows(`select id from public.message_queue where gym_id = $1`, [gymB]),
    )
    assert.equal(seenByA.length, 0)
    await as('anon', null, () => fails(`select public.rpc_generate_messages()`, [], /permission/))
    // marking as sent is a plain update for the owner
    await as('authenticated', ownerB, () =>
      db.query(
        `update public.message_queue set status = 'sent' where member_id = $1 and reason = 'renewal'`,
        [m.id],
      ),
    )
    const sent = await one<{ sent_by: string; sent_at: string | null }>(
      `select sent_by, sent_at from public.message_queue where member_id = $1 and reason = 'renewal'`,
      [m.id],
    )
    assert.equal(sent.sent_by, ownerB)
    assert.ok(sent.sent_at)
  })
  await test('read-only gym: generating messages does nothing', async () => {
    const r = await as('authenticated', ownerC, () =>
      one<{ n: number }>(`select public.rpc_generate_messages() n`),
    )
    assert.equal(r.n, 0)
  })
  await test('dashboard_trend: daily totals for the owner only', async () => {
    const t = await as('authenticated', ownerA, () =>
      one<{ t: Record<string, number> }>(`select public.dashboard_trend() t`),
    )
    assert.ok(Object.values(t.t).reduce((a, b) => a + Number(b), 0) > 0, JSON.stringify(t.t))
    const other = await as('authenticated', ownerB, () =>
      one<{ t: Record<string, number> | null }>(`select public.dashboard_trend($1) t`, [gymA]),
    )
    assert.equal(other.t, null)
  })
  await test('member card receipts carry a description', async () => {
    const card = await as('service_role', null, () =>
      one<{ c: { receipts: { description: string; receipt_no: string }[] } }>(
        `select public.get_member_card($1) c`,
        [tokenA],
      ),
    )
    assert.ok(card.c.receipts.length > 0)
    assert.ok(
      card.c.receipts.every((r) => !!r.description),
      JSON.stringify(card.c.receipts),
    )
  })
  console.log('Growth: leads, PT, insights, member card phase 2 (Phase 8)')
  await test('leads: follow-up + trial ending queued once, converting skips the rest', async () => {
    const lead = await as('authenticated', ownerB, () =>
      one<{ id: string }>(
        `insert into public.leads (gym_id, name, phone, next_follow_up)
         values ($1, 'Usman Lead', '+923335556666', public.today_pk()) returning id`,
        [gymB],
      ),
    )
    const trial = await as('authenticated', ownerB, () =>
      one<{ id: string }>(
        `insert into public.leads (gym_id, name, phone, stage, trial_start, trial_end)
         values ($1, 'Sara Trial', '+923337778888', 'trial', public.today_pk() - 2, public.today_pk())
         returning id`,
        [gymB],
      ),
    )
    await as('authenticated', ownerB, () => db.query(`select public.rpc_generate_messages()`))
    await as('authenticated', ownerB, () => db.query(`select public.rpc_generate_messages()`))
    const q = await as('authenticated', ownerB, () =>
      rows<{ lead_id: string; reason: string; text: string }>(
        `select lead_id, reason, text from public.message_queue where lead_id is not null`,
      ),
    )
    assert.equal(q.length, 2, JSON.stringify(q))
    assert.match(q.find((x) => x.lead_id === lead.id)?.text ?? '', /Usman Lead.*Powerhouse/)
    assert.equal(q.find((x) => x.lead_id === trial.id)?.reason, 'trial_ending')
    // convert the lead: member added, linked, pending follow-up skipped
    const m = await as('authenticated', ownerB, () =>
      one<{ id: string }>(
        `insert into public.members (gym_id, full_name, phone) values ($1, 'Usman Lead', '+923335556666')
         returning id`,
        [gymB],
      ),
    )
    const referrer = await one<{ id: string }>(
      `select id from public.members where gym_id = $1 and full_name = 'Hamza Ali'`,
      [gymB],
    )
    await as('authenticated', ownerB, () =>
      db.query(`select public.rpc_link_new_member($1, $2, $3)`, [m.id, referrer.id, lead.id]),
    )
    const after = await one<{ stage: string; conv: string; ref: string; st: string }>(
      `select l.stage, l.converted_member_id conv, m.referred_by ref,
              (select status from public.message_queue where lead_id = l.id) st
         from public.leads l join public.members m on m.id = l.converted_member_id
        where l.id = $1`,
      [lead.id],
    )
    assert.deepEqual(after, { stage: 'joined', conv: m.id, ref: referrer.id, st: 'skipped' })
    // cross-gym referrer is refused
    await as('authenticated', ownerA, () =>
      fails(`select public.rpc_link_new_member($1, $2)`, [memberA, referrer.id], /not_found/),
    )
  })
  await test('PT: sale makes a pt invoice, sessions count up, cannot pass the package', async () => {
    const trainer = await as('authenticated', ownerA, () =>
      one<{ id: string }>(
        `insert into public.trainers (gym_id, name, commission_pct) values ($1, 'Coach Asad', 20) returning id`,
        [gymA],
      ),
    )
    const pkg = await as('authenticated', ownerA, () =>
      one<{ id: string }>(
        `insert into public.pt_packages (gym_id, name, sessions, price, validity_days)
         values ($1, 'PT 2', 2, 5000, 30) returning id`,
        [gymA],
      ),
    )
    const saleId = '00000000-0000-4000-8000-0000000000a1'
    const sale = await as('authenticated', ownerA, () =>
      one<{ r: { invoice_id: string; replayed: boolean } }>(
        `select public.rpc_sell_pt($1, $2, $3, $4) r`,
        [saleId, memberA, pkg.id, trainer.id],
      ),
    )
    const replay = await as('authenticated', ownerA, () =>
      one<{ r: { replayed: boolean } }>(`select public.rpc_sell_pt($1, $2, $3, $4) r`, [
        saleId,
        memberA,
        pkg.id,
        trainer.id,
      ]),
    )
    assert.equal(replay.r.replayed, true)
    const inv = await one<{ type: string; balance: string }>(
      `select type, balance from public.invoices where id = $1`,
      [sale.r.invoice_id],
    )
    assert.deepEqual({ ...inv, balance: Number(inv.balance) }, { type: 'pt', balance: 5000 })
    await as('authenticated', ownerA, () =>
      db.query(`select public.rpc_collect_payment($1, $2, 5000, 'cash', $3)`, [
        '00000000-0000-4000-8000-0000000000a2',
        memberA,
        sale.r.invoice_id,
      ]),
    )
    for (let i = 0; i < 2; i++) {
      await as('authenticated', ownerA, () =>
        db.query(`insert into public.pt_sessions (gym_id, pt_sale_id) values ($1, $2)`, [
          gymA,
          saleId,
        ]),
      )
    }
    await as('authenticated', ownerA, () =>
      fails(
        `insert into public.pt_sessions (gym_id, pt_sale_id) values ($1, $2)`,
        [gymA, saleId],
        /check/,
      ),
    )
    const s = await one<{ used: number; trainer_id: string }>(
      `select s.sessions_used used, (select trainer_id from public.pt_sessions where pt_sale_id = s.id limit 1)
         from public.pt_sales s where s.id = $1`,
      [saleId],
    )
    assert.equal(s.used, 2)
    assert.equal(s.trainer_id, trainer.id)
    const stats = await as('authenticated', ownerA, () =>
      one<{ s: Record<string, { pt_revenue: number; commission: number; sessions: number }> }>(
        `select public.trainer_stats(public.today_pk() - 30, public.today_pk()) s`,
      ),
    )
    assert.equal(Number(stats.s[trainer.id].pt_revenue), 5000)
    assert.equal(Number(stats.s[trainer.id].commission), 1000)
    assert.equal(Number(stats.s[trainer.id].sessions), 2)
  })
  await test('insights: collected, expenses, profit, PT revenue; other gyms get null', async () => {
    await as('authenticated', ownerA, () =>
      db.query(
        `insert into public.expenses (gym_id, category, amount) values ($1, 'electricity', 2000)`,
        [gymA],
      ),
    )
    const r = await as('authenticated', ownerA, () =>
      one<{ i: Record<string, unknown> }>(
        `select public.insights(date_trunc('month', public.today_pk())::date, public.today_pk()) i`,
      ),
    )
    const i = r.i as {
      collected: number
      expenses: number
      profit: number
      pt_revenue: number
      by_plan: { name: string; kind: string }[]
      status: Record<string, number>
    }
    assert.ok(Number(i.collected) >= 5000)
    assert.equal(Number(i.expenses), 2000)
    assert.equal(Number(i.profit), Number(i.collected) - 2000)
    assert.equal(Number(i.pt_revenue), 5000)
    assert.ok(
      i.by_plan.some((p) => p.name === 'pt' && p.kind === 'type'),
      JSON.stringify(i.by_plan),
    )
    assert.ok('active' in i.status)
    const other = await as('authenticated', ownerB, () =>
      one<{ i: unknown }>(
        `select public.insights(public.today_pk() - 7, public.today_pk(), $1) i`,
        [gymA],
      ),
    )
    assert.equal(other.i, null)
    await as('anon', null, () =>
      fails(`select public.insights(public.today_pk(), public.today_pk())`, [], /permission/),
    )
  })
  await test('member card phase 2: plans, progress, PT left, attendance', async () => {
    await as('authenticated', ownerA, async () => {
      await db.query(
        `insert into public.workout_plans (gym_id, member_id, name, days)
         values ($1, $2, 'Beginner', '[{"title":"Day 1","items":["Squat 3x10"]}]')`,
        [gymA, memberA],
      )
      await db.query(
        `insert into public.diet_plans (gym_id, member_id, name, calories, protein)
         values ($1, $2, 'Lean', 2200, 140)`,
        [gymA, memberA],
      )
      await db.query(
        `insert into public.measurements (gym_id, member_id, weight_kg) values ($1, $2, 78.5)`,
        [gymA, memberA],
      )
    })
    await db.query(
      `insert into public.pt_sales (gym_id, member_id, sessions_total, price) values ($1, $2, 8, 0)`,
      [gymA, memberA],
    )
    const card = await as('service_role', null, () =>
      one<{ c: Record<string, unknown> }>(`select public.get_member_card($1) c`, [tokenA]),
    )
    const c = card.c as {
      workout: { name: string }
      diet: { calories: number }
      progress: { weight_kg: number }[]
      pt: { sessions_total: number }[]
      attendance: string[]
      member: { phone?: string }
    }
    assert.equal(c.workout.name, 'Beginner')
    assert.equal(c.diet.calories, 2200)
    assert.equal(Number(c.progress.at(-1)?.weight_kg), 78.5)
    assert.ok(c.pt.some((p) => p.sessions_total === 8))
    assert.ok(Array.isArray(c.attendance))
    assert.equal(c.member.phone, undefined)
  })

  await test('add-ons: sale is one product invoice, retry does not charge twice, undo only if unpaid', async () => {
    const addon = await as('authenticated', ownerA, () =>
      one<{ id: string }>(
        `insert into public.addons (gym_id, name, price) values ($1, 'Locker', 500) returning id`,
        [gymA],
      ),
    )
    const sell = (id: string, price: number | null = null) =>
      as('authenticated', ownerA, () =>
        one<{ r: { invoice_id: string; replayed: boolean } }>(
          `select public.rpc_sell_addon($1, $2, $3, $4) r`,
          [id, memberA, addon.id, price],
        ),
      )
    const s1 = '00000000-0000-4000-8000-0000000000b1'
    const s2 = '00000000-0000-4000-8000-0000000000b2'
    assert.equal((await sell(s1)).r.replayed, false)
    assert.equal((await sell(s1)).r.replayed, true)
    await sell(s2, 350)
    const inv = await rows<{ id: string; type: string; description: string; balance: string }>(
      `select id, type, description, balance from public.invoices where id in ($1, $2) order by id`,
      [s1, s2],
    )
    assert.deepEqual(
      inv.map((i) => [i.type, i.description, Number(i.balance)]),
      [
        ['product', 'Locker', 500],
        ['product', 'Locker', 350],
      ],
    )
    await as('authenticated', ownerA, () =>
      db.query(`select public.rpc_collect_payment($1, $2, 200, 'cash', $3)`, [
        '00000000-0000-4000-8000-0000000000b3',
        memberA,
        s1,
      ]),
    )
    await assert.rejects(
      () => as('authenticated', ownerA, () => db.query(`select public.rpc_cancel_addon($1)`, [s1])),
      /charge_has_payments/,
    )
    await as('authenticated', ownerA, () => db.query(`select public.rpc_cancel_addon($1)`, [s2]))
    assert.equal((await rows(`select 1 from public.invoices where id = $1`, [s2])).length, 0)

    // membership fees cannot be removed this way
    const fee = await one<{ id: string }>(
      `select id from public.invoices where gym_id = $1 and type = 'membership' limit 1`,
      [gymA],
    )
    await assert.rejects(
      () =>
        as('authenticated', ownerA, () => db.query(`select public.rpc_cancel_addon($1)`, [fee.id])),
      /charge_not_found/,
    )
    await assert.rejects(() => sell('00000000-0000-4000-8000-0000000000b4', 0), /invalid_amount/)

    // another gym: cannot see, sell, or undo; anonymous: nothing at all
    await as('authenticated', ownerB, async () => {
      assert.equal((await rows(`select 1 from public.addons where id = $1`, [addon.id])).length, 0)
    })
    await assert.rejects(
      () =>
        as('authenticated', ownerB, () =>
          db.query(`select public.rpc_sell_addon(gen_random_uuid(), $1, $2)`, [memberA, addon.id]),
        ),
      /addon_not_found/,
    )
    await assert.rejects(
      () => as('authenticated', ownerB, () => db.query(`select public.rpc_cancel_addon($1)`, [s1])),
      /charge_not_found/,
    )
    await assert.rejects(
      () =>
        as('authenticated', ownerB, () =>
          db.query(`insert into public.addons (gym_id, name, price) values ($1, 'X', 1)`, [gymA]),
        ),
      /row-level security/,
    )
    await assert.rejects(
      () => as('anon', null, () => db.query(`select * from public.addons`)),
      /permission denied/,
    )
    await assert.rejects(
      () =>
        as('anon', null, () =>
          db.query(`select public.rpc_sell_addon(gen_random_uuid(), $1, $2)`, [memberA, addon.id]),
        ),
      /permission denied/,
    )

    // read-only gym: no add-ons, no sales
    await db.query(`update public.gyms set status = 'read_only' where id = $1`, [gymA])
    try {
      await assert.rejects(() => sell('00000000-0000-4000-8000-0000000000b5'), /gym_read_only/)
      await assert.rejects(
        () =>
          as('authenticated', ownerA, () =>
            db.query(`insert into public.addons (gym_id, name, price) values ($1, 'X', 1)`, [gymA]),
          ),
        /row-level security/,
      )
    } finally {
      await db.query(`update public.gyms set status = 'active' where id = $1`, [gymA])
    }
  })

  await test('progress photos: own folder only, private, never on the member card', async () => {
    const id = '00000000-0000-4000-8000-0000000000c1'
    const path = `${gymA}/progress/${id}.webp`
    await as('authenticated', ownerA, async () => {
      await db.query(`insert into storage.objects (bucket_id, name) values ('member-photos', $1)`, [
        path,
      ])
      await db.query(
        `insert into public.measurements (id, gym_id, member_id, weight_kg, photo_url)
         values ($1, $2, $3, 77, $4)`,
        [id, gymA, memberA, path],
      )
    })
    await assert.rejects(
      () =>
        as('authenticated', ownerA, () =>
          db.query(
            `insert into public.measurements (gym_id, member_id, photo_url) values ($1, $2, $3)`,
            [gymA, memberA, `${gymB}/progress/x.webp`],
          ),
        ),
      /measurements_photo_own_gym/,
    )
    await as('authenticated', ownerB, async () => {
      assert.equal((await rows(`select 1 from storage.objects where name = $1`, [path])).length, 0)
    })
    const card = await as('service_role', null, () =>
      one<{ c: unknown }>(`select public.get_member_card($1) c`, [tokenA]),
    )
    assert.ok(!JSON.stringify(card.c).includes('/progress/'))
  })

  console.log('Security audit (1700)')

  // Catalog checks: they read the finished schema, so a table or function added later
  // without protection fails here by itself.
  await test('every table has RLS, every view obeys it, anon has no access to anything', async () => {
    const none = async (what: string, sql: string) => assert.deepEqual(await rows(sql), [], what)
    await none(
      'tables without RLS',
      `select relname from pg_class
        where relnamespace = 'public'::regnamespace and relkind in ('r', 'p') and not relrowsecurity`,
    )
    await none(
      'views that skip RLS',
      `select relname from pg_class
        where relnamespace = 'public'::regnamespace and relkind in ('v', 'm')
          and not coalesce(reloptions::text, '') like '%security_invoker=true%'`,
    )
    await none(
      'anon table grants',
      `select c.relname from pg_class c
        where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v', 'm')
          and has_table_privilege('anon', c.oid, 'select, insert, update, delete')`,
    )
    const own = `from pg_proc p where p.pronamespace = 'public'::regnamespace and not exists
      (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')`
    await none(
      'functions anon can call',
      `select p.oid::regprocedure::text ${own} and has_function_privilege('anon', p.oid, 'execute')`,
    )
    await none(
      'definer functions without a fixed search_path',
      `select p.oid::regprocedure::text ${own} and p.prosecdef
         and not coalesce(p.proconfig::text, '') like '%search_path=%'`,
    )
    await none(
      'gym tables without a policy on gym_id',
      `select c.table_name from information_schema.columns c
         join information_schema.tables x using (table_schema, table_name)
        where c.table_schema = 'public' and c.column_name = 'gym_id' and x.table_type = 'BASE TABLE'
          and c.table_name not in ('admin_actions', 'receipt_counters')
          and not exists (select 1 from pg_policies p where p.schemaname = 'public'
                           and p.tablename = c.table_name and p.qual like '%gym_id%')`,
    )
  })

  await test('powerful functions an owner can call are exactly the reviewed ones', async () => {
    const list = await rows<{ f: string }>(
      `select p.proname f from pg_proc p
        where p.pronamespace = 'public'::regnamespace and p.prosecdef
          and has_function_privilege('authenticated', p.oid, 'execute') order by 1`,
    )
    assert.deepEqual(
      list.map((r) => r.f),
      [
        ...['admin_gym_payments', 'admin_list_gyms', 'admin_log_action', 'admin_open_own_gym'],
        ...['admin_platform_stats', 'admin_record_payment', 'admin_set_gym_logo'],
        ...['admin_set_gym_status', 'admin_update_gym', 'can_read_gym', 'can_write_gym'],
        ...['gym_can_write', 'is_super_admin', 'my_gym_id', 'rpc_add_member'],
        ...['rpc_add_membership', 'rpc_cancel_addon', 'rpc_change_plan', 'rpc_checkin'],
        ...['rpc_collect_payment', 'rpc_freeze', 'rpc_generate_messages', 'rpc_import_members'],
        ...['rpc_link_new_member', 'rpc_password_changed', 'rpc_regenerate_card_token'],
        ...['rpc_sell_addon', 'rpc_sell_pt', 'rpc_set_pay_by', 'rpc_unfreeze'],
        ...['rpc_void_payment'],
      ],
      'a new one must be reviewed, then added here',
    )
  })

  await test('two gyms: owner B sees and changes nothing of gym A in any table', async () => {
    const tables = await rows<{ t: string }>(
      `select c.relname t from pg_class c
         join pg_attribute a on a.attrelid = c.oid and a.attname = 'gym_id'
        where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
          and has_table_privilege('authenticated', c.oid, 'select')`,
    )
    assert.ok(tables.length >= 20)
    await as('authenticated', ownerB, async () => {
      for (const { t } of tables) {
        const seen = await rows(`select 1 from public.${t} where gym_id = $1 limit 1`, [gymA])
        assert.equal(seen.length, 0, `${t} leaks`)
      }
      for (const t of ['members', 'plans', 'leads', 'expenses', 'message_queue', 'trainers']) {
        const hit = await db.query(
          `update public.${t} set gym_id = gym_id where gym_id = $1 returning 1`,
          [gymA],
        )
        assert.equal(hit.rows.length, 0, `${t} can be changed`)
      }
    })
  })

  await test('an owner cannot raise their own rights', async () => {
    await as('authenticated', ownerA, async () => {
      const denied = /permission denied/
      const me = [ownerA]
      await fails(`update public.profiles set is_super_admin = true where id = $1`, me, denied)
      await fails(`update public.gyms set subscription_end = '2099-01-01'`, [], denied)
      await fails(`update public.gyms set status = 'active'`, [], denied)
      await fails(`update public.gyms set is_demo = false`, [], denied)
      await fails(`update public.gyms set owner_id = $1`, me, denied)
      await fails(`update public.payments set amount = 1`, [], denied)
      await fails(`delete from public.payments`, [], denied)
      await fails(`update public.invoices set balance = 0`, [], denied)
      await fails(`delete from public.members`, [], denied)
      await fails(`update public.memberships set end_date = '2099-01-01'`, [], denied)
      await fails(`insert into public.platform_payments (gym_id) values ($1)`, [gymA], denied)
      await fails(`select public.admin_list_gyms()`, [], /super_admin_only/)
      await fails(`select public.admin_open_own_gym()`, [], /super_admin_only/)
      await fails(`select public.get_member_card($1)`, [tokenA], denied)
    })
  })

  await test('file links: only this gym’s own folder, no outside addresses', async () => {
    const id = '11111111-2222-4333-8444-555555555555'
    const setPhoto = `update public.members set photo_url = $1 where id = $2`
    await as('authenticated', ownerA, async () => {
      await db.query(setPhoto, [`${gymA}/${id}-1767000000000.webp`, memberA])
      for (const bad of [
        `${gymB}/${id}.webp`,
        `${gymA}/../${gymB}/${id}.webp`,
        `https://evil.example/x.webp`,
      ])
        await fails(setPhoto, [bad, memberA], /members_photo_own_gym/)
      await fails(
        `insert into public.expenses (gym_id, category, amount, receipt_url) values ($1, 'rent', 1, $2)`,
        [gymA, `${gymB}/${id}.webp`],
        /expenses_receipt_own_gym/,
      )
      await fails(
        `select public.rpc_collect_payment(gen_random_uuid(), $1, 1, 'cash', p_screenshot_url => $2)`,
        [memberA, `${gymB}/${id}.webp`],
        /payments_screenshot_own_gym/,
      )
      const setLogo = `update public.gyms set logo_url = $1 where id = $2`
      const logo = (host: string, gym: string) =>
        `https://${host}/storage/v1/object/public/logos/${gym}/logo-1.webp`
      await db.query(setLogo, [logo('abcd.supabase.co', gymA), gymA])
      for (const bad of [
        logo('evil.example', gymA),
        logo('evil.example/x.supabase.co', gymA),
        logo('abcd.supabase.co', gymB),
      ])
        await fails(setLogo, [bad, gymA], /gyms_logo_own_gym/)
    })
    await db.query(`update public.members set photo_url = null where id = $1`, [memberA])
    await db.query(`update public.gyms set logo_url = null where id = $1`, [gymA])
  })

  await test('settings are checked, and one broken gym never stops the daily jobs', async () => {
    const before = (
      await one<{ s: unknown }>(`select settings s from public.gyms where id = $1`, [gymA])
    ).s
    await as('authenticated', ownerA, async () => {
      for (const bad of [
        { expiring_days: 'abc' },
        { inactive_days: 99999999999 },
        { reminder_days: ['x'] },
        { reminder_days: 7 },
        { block_expired_checkin: 'maybe' },
      ])
        await fails(
          `update public.gyms set settings = settings || $1::jsonb where id = $2`,
          [JSON.stringify(bad), gymA],
          /gyms_settings_valid/,
        )
      await db.query(
        `update public.gyms set settings = settings || '{"reminder_days":[7,3,1],"expiring_days":7}' where id = $1`,
        [gymA],
      )
    })
    // A row that is already broken (from before the check): the other gyms still get their jobs.
    await db.exec(`alter table public.gyms drop constraint gyms_settings_valid`)
    await db.query(
      `update public.gyms set settings = '{"expiring_days":"abc","inactive_days":"abc"}' where id = $1`,
      [gymA],
    )
    const done = await one<{ n: number }>(`select public.refresh_all_member_statuses() n`)
    assert.ok(done.n > 0, 'other gyms were refreshed')
    await db.query(`select public.generate_all_message_queues()`)
    await db.query(`update public.gyms set settings = $1 where id = $2`, [before, gymA])
    await db.exec(
      `alter table public.gyms add constraint gyms_settings_valid check (public.valid_gym_settings(settings))`,
    )
  })

  await test('fee dates: the database and the app count the same', async () => {
    const starts = ['2026-12-26', '2027-01-29', '2027-01-30', '2027-01-31', '2027-02-28']
    starts.push('2028-01-31', '2027-03-31', '2027-02-01', '2027-08-15')
    for (const start of starts)
      for (const days of [1, 7, 15, 30, 45, 60, 90, 180, 360, 365, 730]) {
        const r = await one<{ e: string }>(`select public.plan_end($1, $2)::text e`, [start, days])
        assert.equal(r.e, planEnd(start, days), `${start} + ${days}`)
      }
    for (const end of ['2026-12-25', '2026-12-31', '2027-01-20', '2026-11-20', null])
      for (const today of ['2026-12-20', '2026-12-25', '2026-12-26', '2027-01-24', '2027-01-25'])
        for (const days of [7, 30, 365]) {
          const r = await one<{ s: string }>(`select public.next_cycle_start($1, $2, $3)::text s`, [
            end,
            days,
            today,
          ])
          assert.equal(r.s, nextStart(end, days, today), `${end} ${today} ${days}`)
        }
  })

  // ---------------- real life, day by day (the test sets "today")
  const real = await one<{ d: string }>(
    `select pg_get_functiondef('public.today_pk(text)'::regprocedure) d`,
  )
  await db.exec(`create or replace function public.today_pk(p_tz text default 'Asia/Karachi')
    returns date language sql stable set search_path = '' as
    $$ select coalesce(nullif(current_setting('test.today', true), '')::date, (now() at time zone p_tz)::date) $$`)
  const day = (d: string) => db.query(`select set_config('test.today', $1, false)`, [d])
  const desk = <T>(sql: string, args: unknown[]) =>
    as('authenticated', ownerA, () => one<{ r: T }>(sql, args)).then((x) => x.r)
  /** A member whose monthly plan ends on the given day (nothing owed). */
  const memberEnding = async (name: string, end: string) => {
    const { id } = await one<{ id: string }>(
      `insert into public.members (gym_id, full_name, phone, join_date, created_at)
        values ($1, $2, '+923001112233', '2026-11-26', '2026-11-26') returning id`,
      [gymA, name],
    )
    await db.query(
      `insert into public.memberships (gym_id, member_id, plan_id, start_date, end_date, price)
        values ($1, $2, $3, $4::date - 29, $4, 3000)`,
      [gymA, id, monthlyA, end],
    )
    return id
  }
  const paidUntil = await one<{ subscription_end: string }>(
    `select subscription_end::text from public.gyms where id = $1`,
    [gymA],
  )
  const subscription = (d: string) =>
    db.query(`update public.gyms set subscription_end = $1 where id = $2`, [d, gymA])
  await subscription('2028-01-01')
  type Scan = { result: string; warning: string | null; member: { pay_by: string | null } }
  const scan = (id: string, date: string) =>
    desk<Scan>(`select public.rpc_checkin(p_member_id => $1, p_checked_at => $2) r`, [
      id,
      `${date}T06:30:00Z`,
    ])
  const promise = (id: string, date: string | null) =>
    as('authenticated', ownerA, () => rows(`select public.rpc_set_pay_by($1, $2)`, [id, date]))
  const pay = (id: string, amount: number, start: string | null = null) =>
    desk<{ paid_membership: { start_date: string; end_date: string } }>(
      `select public.rpc_collect_payment(gen_random_uuid(), $1, $2, 'cash', null, $3, p_start_date => $4) r`,
      [id, amount, monthlyA, start],
    ).then((r) => [r.paid_membership.start_date, r.paid_membership.end_date])
  const messages = async (id: string) => {
    await db.query(`select public.generate_message_queue($1)`, [gymA])
    const list = await rows<{ reason: string }>(
      `select reason::text from public.message_queue
        where member_id = $1 and due_date = public.today_pk('Asia/Karachi') and status = 'pending'
        order by 1`,
      [id],
    )
    return list.map((m) => m.reason)
  }

  await test('Ali: ended 25 Dec, promises 1 Jan, trains, pays → 26 Dec to 25 Jan', async () => {
    const ali = await memberEnding('Ali', '2026-12-25')
    await day('2026-12-26')
    assert.deepEqual(await messages(ali), ['overdue'])
    assert.equal((await scan(ali, '2026-12-26')).result, 'expired')
    await promise(ali, '2027-01-01')
    assert.deepEqual(await messages(ali), [], 'the waiting reminder is taken back')
    for (const d of ['2026-12-26', '2026-12-27', '2026-12-28', '2027-01-01']) {
      await day(d)
      const r = await scan(ali, d)
      assert.deepEqual(
        [r.result, r.warning, r.member.pay_by],
        ['checked_in', 'promised', '2027-01-01'],
      )
      assert.deepEqual(await messages(ali), d === '2027-01-01' ? ['overdue'] : [], d)
    }
    await day('2027-01-02')
    assert.equal((await scan(ali, '2027-01-02')).result, 'expired', 'promise missed')
    await day('2027-01-03')
    assert.deepEqual(await messages(ali), ['overdue'], 'reminded again')
    assert.deepEqual(await pay(ali, 3000), ['2026-12-26', '2027-01-25'])
    const after = await one(
      `select pay_by, status::text, end_date::text from public.v_member_status where id = $1`,
      [ali],
    )
    assert.deepEqual(after, { pay_by: null, status: 'active', end_date: '2027-01-25' })
    assert.deepEqual(await messages(ali), [], 'paid: no reminder left')
    assert.equal((await scan(ali, '2027-01-03')).warning, null)
  })

  await test('the date stays the same: early, on the day, late, and month after month', async () => {
    for (const [today, start] of [
      ['2026-12-20', '2026-12-26'],
      ['2026-12-25', '2026-12-26'],
      ['2026-12-26', '2026-12-26'],
      ['2027-01-15', '2026-12-26'],
    ] as const) {
      const id = await memberEnding(`Paid ${today}`, '2026-12-25')
      await day(today)
      assert.deepEqual(await pay(id, 3000), [start, '2027-01-25'], today)
      assert.deepEqual(await pay(id, 3000), ['2027-01-26', '2027-02-25'], 'and the next month')
    }
  })

  await test('did not come / left: owner starts today, and after 30 days it is automatic', async () => {
    const zara = await memberEnding('Zara', '2026-12-25')
    await day('2027-01-05')
    assert.deepEqual(await pay(zara, 3000, '2027-01-05'), ['2027-01-05', '2027-02-04'])
    const bilal = await memberEnding('Bilal', '2026-12-25')
    await day('2027-02-10')
    assert.deepEqual(await pay(bilal, 3000), ['2027-02-10', '2027-03-09'])
  })

  await test('part payment: plan is on, the rest can be promised too', async () => {
    const hamza = await memberEnding('Hamza', '2026-12-25')
    await day('2027-01-01')
    assert.deepEqual(await pay(hamza, 1000), ['2026-12-26', '2027-01-25'])
    await promise(hamza, '2027-01-09')
    assert.equal((await scan(hamza, '2027-01-01')).result, 'checked_in')
    await day('2027-01-02') // 7 days after the due date, but promised for the 9th
    assert.deepEqual(await messages(hamza), [])
    await day('2027-01-09')
    assert.deepEqual(await messages(hamza), ['due_fee'])
    await desk(`select public.rpc_collect_payment(gen_random_uuid(), $1, 50, 'cash') r`, [hamza])
    const still = `select pay_by::text from public.members where id = $1`
    assert.equal((await one<{ pay_by: string }>(still, [hamza])).pay_by, '2027-01-09')
    const inv = await one<{ id: string }>(
      `select id from public.invoices where member_id = $1 and balance > 0`,
      [hamza],
    )
    await desk(`select public.rpc_collect_payment(gen_random_uuid(), $1, 2000, 'cash', $2) r`, [
      ...[hamza, inv.id],
    ])
    assert.equal((await one<{ pay_by: null }>(still, [hamza])).pay_by, null)
    assert.deepEqual(await messages(hamza), [])
  })

  await test('no promise: reminders 1, 3 and 7 days late, then win-back on day 15', async () => {
    const omar = await memberEnding('Omar', '2026-12-25')
    const got: Record<string, string[]> = {}
    for (let n = 26; n <= 42; n++) {
      const d = new Date(Date.UTC(2026, 11, n)).toISOString().slice(0, 10)
      await day(d)
      const m = await messages(omar)
      if (m.length) got[d] = m
    }
    assert.deepEqual(got, {
      '2026-12-26': ['overdue'],
      '2026-12-28': ['overdue'],
      '2027-01-01': ['overdue'],
      '2027-01-09': ['win_back'],
    })
  })

  await test('promise rules: within a month, own members only, can be removed', async () => {
    const sara = await memberEnding('Sara', '2026-12-25')
    await day('2026-12-28')
    await as('authenticated', ownerA, async () => {
      await fails(`select public.rpc_set_pay_by($1, '2026-12-27')`, [sara], /invalid_pay_by/)
      await fails(`select public.rpc_set_pay_by($1, '2027-02-20')`, [sara], /invalid_pay_by/)
    })
    await as('authenticated', ownerB, () =>
      fails(`select public.rpc_set_pay_by($1, '2026-12-29')`, [sara], /member_not_found/),
    )
    await promise(sara, '2026-12-29')
    assert.equal((await scan(sara, '2026-12-28')).result, 'checked_in')
    await promise(sara, null)
    await day('2026-12-29')
    assert.equal((await scan(sara, '2026-12-29')).result, 'expired')
  })
  await day('')
  await subscription(paidUntil.subscription_end)
  await db.exec(real.d)

  await test('demo gym is read-only', async () => {
    const demo = await one<{ id: string; owner_id: string }>(
      `select id, owner_id from public.gyms where is_demo limit 1`,
    )
    await as('authenticated', demo.owner_id, async () => {
      assert.ok((await rows(`select 1 from public.members`)).length > 0, 'can look around')
      await fails(
        `insert into public.plans (gym_id, name, duration_days, price) values ($1, 'X', 30, 1)`,
        [demo.id],
        /row-level security/,
      )
      await fails(`select public.rpc_import_members('[]')`, [], /gym_read_only/)
      await fails(
        `insert into storage.objects (bucket_id, name) values ('member-photos', $1)`,
        [`${demo.id}/x.webp`],
        /row-level security/,
      )
    })
  })

  await test('all-gyms job runs', async () => {
    await db.query(`select public.generate_all_message_queues()`)
  })

  await test('cleanup: the unused view and the spare index are gone', async () => {
    const r = await one<{ view: string | null; idx: string | null }>(
      `select to_regclass('public.v_dues')::text as view, to_regclass('public.trainers_gym_id_idx')::text as idx`,
    )
    assert.deepEqual(r, { view: null, idx: null })
  })

  await test('daily jobs run cleanly', async () => {
    await db.query(`select public.mark_overdue_invoices()`)
    await db.query(`select public.refresh_all_member_statuses()`)
  })

  console.log(`\nAll ${passed} checks passed.`)
  await db.close()
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
