import { Building2, CalendarClock, Plus, Search, TrendingUp, Wallet } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { LanguageToggle } from '@/components/shared/LanguageToggle'
import { EmptyState } from '@/components/shared/Misc'
import { MemberRow } from '@/components/shared/Rows'
import { FilterChips } from '@/components/shared/SegmentedControl'
import { StatTile } from '@/components/shared/StatTile'
import { Card, SectionHeader } from '@/components/ui/card'
import { formatDate, formatRs } from '@/lib/format'
import { errorMessage } from '@/lib/errors'
import type { AdminGymRow } from '@/types/database'
import { useAdminGyms, usePlatformStats } from './api'
import { AdminStatusBadge } from './components'
import { adminGymStatus, type AdminGymStatus } from './status'

type Filter = 'all' | 'active' | 'expiring' | 'readOnly' | 'suspended' | 'demo'

const filterMatches: Record<Filter, (s: AdminGymStatus) => boolean> = {
  all: () => true,
  active: (s) => s === 'active' || s === 'expiring',
  expiring: (s) => s === 'expiring',
  readOnly: (s) => s === 'read_only',
  suspended: (s) => s === 'suspended',
  demo: (s) => s === 'demo',
}

export default function AdminHomePage() {
  const { t } = useTranslation()
  const gyms = useAdminGyms()
  const stats = usePlatformStats()
  const [filter, setFilter] = useState<Filter>('all')
  const [query, setQuery] = useState('')

  const withStatus = useMemo(
    () => (gyms.data ?? []).map((g) => ({ gym: g, status: adminGymStatus(g) })),
    [gyms.data],
  )

  const counts = useMemo(() => {
    const c = {} as Record<Filter, number>
    for (const f of Object.keys(filterMatches) as Filter[]) {
      c[f] = withStatus.filter((x) => filterMatches[f](x.status)).length
    }
    return c
  }, [withStatus])

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    return withStatus.filter(
      ({ gym, status }) =>
        filterMatches[filter](status) &&
        (!q ||
          [gym.name, gym.city, gym.owner_name, gym.owner_email, gym.slug]
            .filter(Boolean)
            .some((v) => v!.toLowerCase().includes(q))),
    )
  }, [withStatus, filter, query])

  const s = stats.data

  return (
    <div className="flex flex-col gap-6 pb-20 sm:pb-0">
      <div className="flex items-center justify-between gap-3">
        <h1 className="font-display text-h1 text-ink">{t('admin.dashboard')}</h1>
        <LanguageToggle className="sm:hidden" />
        <Link
          to="/admin/gyms/new"
          className="btn-3d btn-3d-primary hidden h-11 items-center gap-2 rounded-control px-4 text-body font-semibold sm:inline-flex"
        >
          <Plus size={18} aria-hidden="true" />
          {t('admin.newGym')}
        </Link>
      </div>

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label={t('admin.dashboard')}>
        <StatTile
          icon={Building2}
          label={t('admin.stats.active')}
          value={s ? String(s.gyms_active) : '–'}
          progress={s && s.gyms_total ? s.gyms_active / s.gyms_total : undefined}
          caption={s ? t('admin.stats.ofTotal', { count: s.gyms_total }) : undefined}
        />
        <StatTile
          icon={TrendingUp}
          label={t('admin.stats.mrr')}
          value={s ? formatRs(s.mrr) : '–'}
        />
        <StatTile
          icon={Wallet}
          label={t('admin.stats.income')}
          value={s ? formatRs(s.income_month) : '–'}
        />
        <StatTile
          icon={CalendarClock}
          iconColor="var(--warning)"
          label={t('admin.stats.expiring')}
          value={s ? String(s.gyms_expiring) : '–'}
        />
      </section>

      <Card className="flex flex-col gap-4 p-4 sm:p-5">
        <SectionHeader title={t('admin.gyms')} />
        <label className="flex h-12 items-center gap-2 rounded-control bg-surface-2 px-3.5 ring-1 ring-transparent focus-within:ring-brand-400">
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
          className="-mx-4 px-4 sm:-mx-5 sm:px-5"
          options={(['all', 'active', 'expiring', 'readOnly', 'suspended', 'demo'] as const).map(
            (f) => ({ value: f, label: t(`admin.filters.${f}`), count: counts[f] }),
          )}
        />

        {gyms.isPending && <p className="py-6 text-center text-ink-3">{t('common.loading')}</p>}
        {gyms.isLoadingError && (
          <p role="alert" className="py-6 text-center text-danger">
            {errorMessage(gyms.error)}
          </p>
        )}
        {gyms.data?.length === 0 && (
          <EmptyState
            icon={Building2}
            title={t('admin.empty')}
            body={t('admin.emptyBody')}
            action={
              <Link
                to="/admin/gyms/new"
                className="btn-3d btn-3d-primary inline-flex h-11 items-center gap-2 rounded-control px-5 text-body font-semibold"
              >
                <Plus size={18} aria-hidden="true" />
                {t('admin.newGym')}
              </Link>
            }
          />
        )}
        {gyms.data && gyms.data.length > 0 && visible.length === 0 && (
          <p className="py-6 text-center text-ink-3">{t('admin.noMatch')}</p>
        )}

        <ul className="flex flex-col divide-y">
          {visible.map(({ gym, status }) => (
            <li key={gym.id}>
              <GymListRow gym={gym} status={status} />
            </li>
          ))}
        </ul>
      </Card>

      {/* Mobile: floating "New gym" (3D FAB) */}
      <Link
        to="/admin/gyms/new"
        aria-label={t('admin.newGym')}
        className="btn-3d btn-3d-primary fixed end-5 bottom-[max(1.25rem,env(safe-area-inset-bottom))] z-30 grid size-14 place-items-center rounded-full sm:hidden"
      >
        <Plus size={26} aria-hidden="true" />
      </Link>
    </div>
  )
}

function GymListRow({ gym, status }: { gym: AdminGymRow; status: AdminGymStatus }) {
  const { t } = useTranslation()
  const ended = status === 'read_only'
  const subline = [
    gym.city,
    gym.owner_name ?? gym.owner_email,
    t('admin.members', { count: gym.members_count }),
  ]
    .filter(Boolean)
    .join(' · ')
  return (
    <Link to={`/admin/gyms/${gym.id}`} className="block rounded-tile hover:bg-surface-2/60">
      <MemberRow
        name={gym.name}
        photoUrl={gym.logo_url}
        subline={subline}
        trailing={
          <div className="flex flex-col items-end gap-0.5">
            <AdminStatusBadge status={status} />
            <span className="text-caption text-ink-3 num">
              {t(ended ? 'admin.endedOn' : 'admin.endsOn', {
                date: formatDate(gym.subscription_end, 'd MMM yy'),
              })}
            </span>
          </div>
        }
      />
    </Link>
  )
}
