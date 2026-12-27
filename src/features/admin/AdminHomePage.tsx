import {
  Building2,
  CalendarClock,
  CircleCheck,
  Inbox,
  ListTodo,
  KeyRound,
  Languages,
  Plus,
  Search,
  Settings,
  type LucideIcon,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router'
import { AmountDisplay } from '@/components/shared/AmountDisplay'
import { IconChip } from '@/components/shared/Avatar'
import { LanguageToggle } from '@/components/shared/LanguageToggle'
import { EmptyState, WhatsAppButton } from '@/components/shared/Misc'
import { MemberRow } from '@/components/shared/Rows'
import { FilterChips, SegmentedControl } from '@/components/shared/SegmentedControl'
import { ThemeToggle } from '@/components/shared/ThemeToggle'
import { Button } from '@/components/ui/button'
import { Card, SectionHeader } from '@/components/ui/card'
import { Sheet } from '@/components/ui/dialog'
import { NewPasswordForm } from '@/features/auth/NewPasswordForm'
import { APP_URL } from '@/lib/env'
import { isLifetime } from '@/features/auth/access'
import { errorMessage } from '@/lib/errors'
import { daysLeft, dotJoin, formatDate, formatRs } from '@/lib/format'
import type { AdminGymRow } from '@/types/database'
import { useAdminGyms, useClientRequests, usePlatformStats } from './api'
import { AdminStatusBadge } from './components'
import { Requests } from './Requests'
import { adminGymStatus, TODO_KINDS, todoKind, type AdminGymStatus, type TodoKind } from './status'

const TABS = ['requests', 'gyms', 'todo', 'settings'] as const
type Tab = (typeof TABS)[number]
type Row = { gym: AdminGymRow; status: AdminGymStatus; todo: TodoKind | null }

/** Founder home: money, three counts, then Requests · Gyms · To do · Settings. */
export default function AdminHomePage() {
  const { t } = useTranslation()
  const gyms = useAdminGyms()
  const stats = usePlatformStats()
  const requests = useClientRequests()
  const [params, setParams] = useSearchParams()

  const rows = useMemo<Row[]>(
    () =>
      (gyms.data ?? []).map((gym) => {
        const status = adminGymStatus(gym)
        return { gym, status, todo: todoKind(gym, status) }
      }),
    [gyms.data],
  )
  const count = (k: TodoKind) => rows.filter((r) => r.todo === k).length
  const todoTotal = TODO_KINDS.reduce((n, k) => n + count(k), 0)
  const waiting = requests.data?.filter((r) => r.status === 'pending').length ?? 0

  // Without a choice in the link: whatever waits for the founder, else the gyms.
  const tab: Tab =
    TABS.find((x) => x === params.get('tab')) ??
    (waiting > 0 ? 'requests' : todoTotal > 0 ? 'todo' : 'gyms')
  const askedKind = TODO_KINDS.find((k) => k === params.get('show'))
  const kind = askedKind ?? TODO_KINDS.find((k) => count(k) > 0) ?? 'renewal'
  const show = (next: Tab, k?: TodoKind) =>
    setParams(k ? { tab: next, show: k } : { tab: next }, { replace: true })

  const s = stats.data
  const num = (n: number) => (gyms.data ? String(n) : '–')

  return (
    <div className="flex flex-col gap-5">
      <h1 className="sr-only">{t('admin.dashboard')}</h1>

      <div className="grid gap-3 lg:grid-cols-12">
        <section className="relative overflow-hidden rounded-hero bg-gradient-hero p-5 text-white shadow-hero lg:col-span-5">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -end-16 -top-20 size-56 rounded-full border-[28px] border-white/[0.05]"
          />
          <p className="text-micro text-white/70 uppercase">{t('admin.stats.income')}</p>
          {s ? (
            <AmountDisplay value={s.income_month} size="lg" className="mt-1 block" />
          ) : (
            <p className="mt-1 text-display-lg">–</p>
          )}
          <p className="mt-1 text-caption text-white/75">
            {s
              ? dotJoin(
                  t('admin.mrrLine', { amount: formatRs(s.mrr) }),
                  t('admin.members', { count: s.members_total }),
                )
              : t('common.loading')}
          </p>
        </section>
        <div className="grid grid-cols-3 gap-3 lg:col-span-7">
          <CountTile
            icon={Inbox}
            value={requests.data ? String(waiting) : '–'}
            label={t('admin.tiles.requests')}
            onClick={() => show('requests')}
          />
          <CountTile
            icon={Building2}
            value={num(rows.filter((r) => r.status !== 'demo').length)}
            label={t('admin.tiles.gyms')}
            onClick={() => show('gyms')}
          />
          <CountTile
            icon={CalendarClock}
            color="var(--warning)"
            value={num(count('renewal') + count('ended'))}
            label={t('admin.tiles.renewals')}
            onClick={() => show('todo', count('renewal') > 0 ? 'renewal' : 'ended')}
          />
        </div>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <SegmentedControl
          label={t('admin.tabs.label')}
          value={tab}
          onChange={(v) => show(v)}
          className="sm:max-w-xl"
          options={[
            { value: 'requests', label: t('admin.tabs.requests'), icon: Inbox, count: waiting },
            { value: 'gyms', label: t('admin.tabs.gyms'), icon: Building2 },
            { value: 'todo', label: t('admin.tabs.todo'), icon: ListTodo, count: todoTotal },
            { value: 'settings', label: t('admin.tabs.settings'), icon: Settings },
          ]}
        />
        <Link
          to="/admin/clients/new"
          className="btn-3d btn-3d-primary inline-flex h-[52px] shrink-0 items-center justify-center gap-2 rounded-control px-6 text-title font-semibold sm:ms-auto sm:h-12"
        >
          <Plus size={18} aria-hidden="true" />
          {t('admin.addClient')}
        </Link>
      </div>

      {tab === 'settings' ? (
        <AdminSettings />
      ) : tab === 'requests' ? (
        <Requests />
      ) : gyms.isPending ? (
        <p className="py-6 text-center text-ink-3">{t('common.loading')}</p>
      ) : gyms.isLoadingError ? (
        <p role="alert" className="py-6 text-center text-danger">
          {errorMessage(gyms.error)}
        </p>
      ) : tab === 'todo' ? (
        <TodoList rows={rows} kind={kind} onKind={(k) => show('todo', k)} />
      ) : (
        <GymList rows={rows} />
      )}
    </div>
  )
}

function CountTile({
  icon,
  color,
  value,
  label,
  onClick,
}: {
  icon: LucideIcon
  color?: string
  value: string
  label: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-w-0 flex-col items-start gap-2 rounded-card bg-surface p-4 text-start shadow-card transition-transform hover:-translate-y-0.5"
    >
      <IconChip icon={icon} color={color} size={36} />
      <span className="font-brand text-h1 font-bold text-ink num">{value}</span>
      <span className="text-caption text-ink-3">{label}</span>
    </button>
  )
}

// ---------------------------------------------------------------- to do

function TodoList({
  rows,
  kind,
  onKind,
}: {
  rows: Row[]
  kind: TodoKind
  onKind: (k: TodoKind) => void
}) {
  const { t } = useTranslation()
  const list = rows
    .filter((r) => r.todo === kind)
    .sort((a, b) => a.gym.subscription_end.localeCompare(b.gym.subscription_end))

  return (
    <section className="flex flex-col gap-3">
      <FilterChips
        label={t('admin.todo.label')}
        value={kind}
        onChange={onKind}
        options={TODO_KINDS.map((k) => ({
          value: k,
          label: t(`admin.todo.${k}`),
          count: rows.filter((r) => r.todo === k).length,
        }))}
      />
      {list.length === 0 ? (
        <Card>
          <EmptyState
            icon={CircleCheck}
            title={t('admin.todo.empty')}
            body={t(`admin.todo.emptyBody.${kind}`)}
          />
        </Card>
      ) : (
        <ul className="grid gap-3 lg:grid-cols-2">
          {list.map(({ gym, status }) => {
            const phone = gym.owner_phone ?? gym.whatsapp_phone
            return (
              <li
                key={gym.id}
                className="flex min-w-0 items-center gap-2 rounded-card bg-surface px-4 py-2 shadow-card"
              >
                <Link
                  to={`/admin/gyms/${gym.id}`}
                  className="min-w-0 flex-1 rounded-tile hover:bg-surface-2/60"
                >
                  <MemberRow
                    name={gym.name}
                    photoUrl={gym.logo_url}
                    subline={dotJoin(gym.owner_name ?? gym.owner_email, gym.city)}
                    trailing={
                      <div className="flex flex-col items-end gap-0.5">
                        <AdminStatusBadge status={status} />
                        <span className="text-caption text-ink-3 num">
                          {kind === 'renewal'
                            ? t('admin.todo.daysLeft', { count: daysLeft(gym.subscription_end) })
                            : kind === 'ended'
                              ? formatDate(gym.subscription_end, 'd MMM yy')
                              : formatDate(gym.created_at, 'd MMM yy')}
                        </span>
                      </div>
                    }
                  />
                </Link>
                {phone && (
                  <WhatsAppButton
                    round
                    phone={phone}
                    label={t('admin.todo.remind', { gym: gym.name })}
                    text={t(`admin.todo.wa.${kind}`, {
                      name: gym.owner_name ?? '',
                      gym: gym.name,
                      date: formatDate(gym.subscription_end),
                      url: `${APP_URL}/login`,
                      interpolation: { escapeValue: false },
                    })}
                  />
                )}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

// ---------------------------------------------------------------- gyms

const FILTERS = ['all', 'active', 'expiring', 'readOnly', 'suspended', 'demo'] as const
type Filter = (typeof FILTERS)[number]

const filterMatches: Record<Filter, (s: AdminGymStatus) => boolean> = {
  all: () => true,
  active: (s) => s === 'active' || s === 'expiring',
  expiring: (s) => s === 'expiring',
  readOnly: (s) => s === 'read_only',
  suspended: (s) => s === 'suspended',
  demo: (s) => s === 'demo',
}

function GymList({ rows }: { rows: Row[] }) {
  const { t } = useTranslation()
  const [filter, setFilter] = useState<Filter>('all')
  const [query, setQuery] = useState('')
  const q = query.trim().toLowerCase()
  const visible = rows.filter(
    ({ gym, status }) =>
      filterMatches[filter](status) &&
      (!q ||
        [gym.name, gym.city, gym.owner_name, gym.owner_email, gym.slug].some((v) =>
          v?.toLowerCase().includes(q),
        )),
  )

  if (rows.length === 0)
    return (
      <Card>
        <EmptyState icon={Building2} title={t('admin.empty')} body={t('admin.emptyBody')} />
      </Card>
    )

  return (
    <section className="flex flex-col gap-3">
      <label className="flex h-12 items-center gap-2 rounded-control bg-surface px-3.5 shadow-card ring-1 ring-transparent focus-within:ring-brand-400">
        <Search size={18} className="text-ink-3" aria-hidden="true" />
        <span className="sr-only">{t('admin.searchGyms')}</span>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('admin.searchGyms')}
          className="h-full min-w-0 flex-1 bg-transparent text-body text-ink outline-none placeholder:text-ink-3"
        />
      </label>
      <FilterChips
        label={t('admin.filters.label')}
        value={filter}
        onChange={setFilter}
        options={FILTERS.map((f) => ({
          value: f,
          label: t(`admin.filters.${f}`),
          count: rows.filter((r) => filterMatches[f](r.status)).length,
        }))}
      />
      {visible.length === 0 && <p className="py-6 text-center text-ink-3">{t('admin.noMatch')}</p>}
      <ul className="grid gap-3 lg:grid-cols-2">
        {visible.map(({ gym, status }) => (
          <li key={gym.id} className="min-w-0">
            <Link
              to={`/admin/gyms/${gym.id}`}
              className="block rounded-card bg-surface px-4 py-2 shadow-card transition-transform hover:-translate-y-0.5"
            >
              <MemberRow
                name={gym.name}
                photoUrl={gym.logo_url}
                subline={dotJoin(
                  gym.city,
                  gym.owner_name ?? gym.owner_email,
                  t('admin.members', { count: gym.members_count }),
                )}
                trailing={
                  <div className="flex flex-col items-end gap-0.5">
                    <AdminStatusBadge status={status} />
                    <span className="text-caption text-ink-3 num">
                      {isLifetime(gym.subscription_end)
                        ? t('admin.deal.lifetime')
                        : t(status === 'read_only' ? 'admin.endedOn' : 'admin.endsOn', {
                            date: formatDate(gym.subscription_end, 'd MMM yy'),
                          })}
                    </span>
                  </div>
                }
              />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}

// ---------------------------------------------------------------- settings

function AdminSettings() {
  const { t } = useTranslation()
  const [pwOpen, setPwOpen] = useState(false)
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      <Card className="flex flex-col gap-4">
        <div className="flex items-center gap-2">
          <Languages size={18} aria-hidden="true" className="text-accent-strong" />
          <SectionHeader title={t('admin.settings.appearance')} className="flex-1" />
        </div>
        <div className="flex items-center justify-between gap-3">
          <LanguageToggle />
          <ThemeToggle />
        </div>
      </Card>
      <Card className="flex flex-col gap-4">
        <div className="flex items-center gap-2">
          <KeyRound size={18} aria-hidden="true" className="text-accent-strong" />
          <SectionHeader title={t('admin.settings.account')} className="flex-1" />
        </div>
        <Button variant="secondary" size="lg" block onClick={() => setPwOpen(true)}>
          {t('settings.account.changePassword')}
        </Button>
      </Card>
      <Sheet
        open={pwOpen}
        onClose={() => setPwOpen(false)}
        title={t('settings.account.changePassword')}
      >
        {pwOpen && <NewPasswordForm onDone={() => setPwOpen(false)} />}
      </Sheet>
    </div>
  )
}
