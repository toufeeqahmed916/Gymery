/** Pure logic: money, dates, phones, register import, WhatsApp links, texts. `npm run test:unit` */
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { gymAccess } from '@/features/auth/access'
import {
  guessMapping,
  parseDate,
  parseGender,
  parsePhone,
  parseRupees,
  readSheet,
} from '@/features/setup/import'
import { adminGymStatus, todoKind } from '@/features/admin/status'
import { readBlocks } from '@/lib/blocks'
import {
  daysLeft,
  dotJoin,
  formatCompactRs,
  formatDate,
  formatPhonePK,
  formatRs,
  isolate,
  splitAmount,
  todayPK,
  toStoragePhonePK,
} from '@/lib/format'
import { stripTags } from '@/lib/format'
import { renderTemplate, waLink } from '@/lib/whatsapp'

test('money: lakh and international grouping, whole rupees', () => {
  assert.equal(formatRs(248600), 'Rs 2,48,600')
  assert.equal(formatRs(248600, 'international'), 'Rs 248,600')
  assert.equal(formatRs(-3000), '-Rs 3,000')
  assert.equal(formatRs(0), 'Rs 0')
  assert.equal(formatCompactRs(9500), 'Rs 9,500')
  assert.equal(formatCompactRs(11500), 'Rs 11.5k')
  assert.equal(formatCompactRs(120000), 'Rs 1.2L')
  assert.deepEqual(splitAmount(248600), { head: '2,48,', tail: '600' })
})

test('dates: always Pakistan time, whatever the phone is set to', () => {
  // 23 Dec 20:00 UTC is already 24 Dec, 1 AM in Pakistan
  const late = new Date('2026-12-23T20:00:00Z')
  assert.equal(todayPK(late), '2026-12-24')
  assert.equal(formatDate(late), '24 Dec 2026')
  assert.equal(daysLeft('2026-12-24', late), 0)
  assert.equal(daysLeft('2026-12-31', late), 7)
  assert.equal(daysLeft('2026-12-23', late), -1)
})

test('phones: every way a number is written in Pakistan', () => {
  for (const v of ['03001234567', '0300-1234567', '+92 300 1234567', '923001234567'])
    assert.equal(toStoragePhonePK(v), '+923001234567', v)
  for (const v of ['', '0421234567', '0300123456', '030012345678', '+1 300 1234567'])
    assert.equal(toStoragePhonePK(v), null, v)
  assert.equal(parsePhone(3001234567), '+923001234567')
  assert.equal(formatPhonePK('+923001234567'), '0300 1234567')
})

test('register import: dates day-first, money, gender, columns', () => {
  assert.equal(parseDate('01/03/2025'), '2025-03-01')
  assert.equal(parseDate('24 Jan 26'), '2026-01-24')
  assert.equal(parseDate('2026-01-24'), '2026-01-24')
  assert.equal(parseDate('31/02/2026'), null)
  assert.equal(parseDate('soon'), null)
  assert.equal(parseRupees('Rs 1,500/-'), 1500)
  assert.equal(parseRupees(''), 0)
  assert.equal(parseRupees('-500'), null)
  assert.equal(parseRupees('abc'), null)
  assert.equal(parseGender('Mard'), 'male')
  assert.equal(parseGender('خاتون'), 'female')
  const m = guessMapping(['Name', 'Mobile No', 'Package', 'Joining', 'Due date', 'Dues'])
  assert.deepEqual(
    [m.full_name, m.phone, m.plan, m.join_date, m.end_date, m.dues, m.gender],
    [0, 1, 2, 3, 4, 5, -1],
  )
})

test('register import: a formula in a file stays plain text', async () => {
  const csv = 'Name,Phone\n"=HYPERLINK(""http://evil"",""x"")",03001234567\nAli,03007654321\n'
  const sheet = await readSheet(new File([csv], 'members.csv', { type: 'text/csv' }))
  assert.deepEqual(sheet.headers, ['Name', 'Phone'])
  assert.equal(sheet.rows.length, 2)
})

test('WhatsApp: right number, text cannot break out of the link', () => {
  const link = waLink('03001234567', 'Fee & dues: 100%\n#1 ?x=')
  const url = new URL(link)
  assert.equal(url.origin + url.pathname, 'https://wa.me/923001234567')
  assert.equal(url.searchParams.get('text'), 'Fee & dues: 100%\n#1 ?x=')
  assert.equal([...url.searchParams].length, 1)
  assert.equal(
    renderTemplate('Hi {member_name}, {unknown} {amount}', { member_name: '{amount}', amount: 5 }),
    'Hi {amount}, {unknown} 5',
  )
})

test('gym access: ended, suspended and demo gyms are not writable', () => {
  const gym = { status: 'active' as const, subscription_end: '2099-01-01', is_demo: false }
  assert.equal(gymAccess(gym).kind, 'active')
  assert.equal(gymAccess({ ...gym, subscription_end: '2020-01-01' }).kind, 'read_only')
  assert.equal(gymAccess({ ...gym, status: 'read_only' }).kind, 'read_only')
  assert.equal(gymAccess({ ...gym, status: 'suspended' }).kind, 'suspended')
  assert.equal(gymAccess({ ...gym, is_demo: true }).kind, 'demo')
})

test('workout and diet plans survive bad data', () => {
  assert.deepEqual(readBlocks(null as never), [])
  assert.deepEqual(readBlocks([null, 'x', { title: 5, items: ['a', 2] }] as never), [
    { title: '', items: ['a'] },
  ])
})

test('English and Urdu have the same texts and the same {{values}}', () => {
  const load = (l: string) => JSON.parse(readFileSync(`src/i18n/${l}.json`, 'utf8')) as object
  const flat = (o: object, p = ''): [string, string][] =>
    Object.entries(o).flatMap(([k, v]) =>
      typeof v === 'object' && v ? flat(v as object, `${p}${k}.`) : [[p + k, String(v)]],
    )
  const en = new Map(flat(load('en')))
  const ur = new Map(flat(load('ur')))
  assert.deepEqual([...ur.keys()].sort(), [...en.keys()].sort())
  const vars = (s = '') => [...new Set(s.match(/\{\{\w+\}\}/g) ?? [])].sort()
  for (const [key, text] of en) assert.deepEqual(vars(ur.get(key)), vars(text), key)
})

test('secrets and unsafe HTML never enter the app code', () => {
  const files = (dir: string): string[] =>
    readdirSync(dir).flatMap((f) => {
      const p = join(dir, f)
      return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(p) ? [p] : []
    })
  for (const file of files('src')) {
    const code = readFileSync(file, 'utf8')
    assert.doesNotMatch(code, /SERVICE_ROLE|sb_secret_/, file)
    assert.doesNotMatch(code, /dangerouslySetInnerHTML|\.innerHTML|\beval\(/, file)
  }
  const example = readFileSync('.env.example', 'utf8')
  assert.doesNotMatch(example, /VITE_\w*(SERVICE|SECRET|PASSWORD)/)
})

test('Urdu screens: names and dates keep their order, links and emails stay clean', () => {
  assert.equal(dotJoin('Monthly', null, false, '', '20 days left'), 'Monthly · 20 days left')
  assert.equal(isolate('23 Dec 2026'), '23 Dec 2026')
  const g = globalThis as { document?: unknown }
  g.document = { documentElement: { lang: 'ur' } }
  try {
    assert.equal(isolate('23 Dec 2026'), '\u206823 Dec 2026\u2069')
    assert.equal(isolate('12'), '12')
    assert.equal(isolate('https://gymery.app/m/abc'), 'https://gymery.app/m/abc')
    assert.equal(isolate('owner@example.com'), 'owner@example.com')
    assert.equal(dotJoin('Monthly', 'x'), '\u2068Monthly\u2069 · \u2068x\u2069')
  } finally {
    delete g.document
  }
})

test('texts that are sent or copied never get invisible marks', () => {
  const read = (f: string) => readFileSync(f, 'utf8')
  assert.match(read('src/features/admin/components.tsx'), /interpolation: \{ escapeValue: false \}/)
  for (const f of [
    'src/features/settings/SettingsPage.tsx',
    'src/components/layout/SubscriptionBanner.tsx',
  ])
    assert.match(read(f), /subscription\.waMessage[\s\S]{0,120}escapeValue: false/)
})

test('code tags never stay in names, normal text does', () => {
  assert.equal(stripTags('Test <b>Expired</b> Khan'), 'Test Expired Khan')
  assert.equal(stripTags('<img src=x onerror=alert(1)>Ali'), 'Ali')
  assert.equal(stripTags('age < 30, weight > 80 <3'), 'age < 30, weight > 80 <3')
})

test('admin to-do: each gym is in one group at most', () => {
  const day = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10)
  const kind = (over: object) => {
    const g = {
      is_demo: false,
      status: 'active' as const,
      subscription_end: day(60),
      setup_done: true,
      owner_must_change_password: false,
      ...over,
    }
    return todoKind(g, adminGymStatus(g))
  }
  assert.equal(kind({}), null)
  assert.equal(kind({ subscription_end: day(4) }), 'renewal')
  assert.equal(kind({ subscription_end: day(-5), setup_done: false }), 'ended')
  assert.equal(kind({ setup_done: false }), 'notStarted')
  assert.equal(kind({ status: 'suspended', setup_done: false }), null)
  assert.equal(kind({ is_demo: true, subscription_end: day(-5) }), null)
})
