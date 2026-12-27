import { FileSpreadsheet, Search, UserPlus, Users } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate, useSearchParams } from 'react-router'
import { PageHeader } from '@/components/layout/PageHeader'
import { EmptyState, WhatsAppButton } from '@/components/shared/Misc'
import { MemberRow } from '@/components/shared/Rows'
import { FilterChips } from '@/components/shared/SegmentedControl'
import { StatusBadge } from '@/components/shared/StatusBadge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Field, SelectField } from '@/components/ui/input'
import { useOwnerGym } from '@/features/app/owner'
import { FormError } from '@/features/auth/AuthShell'
import { errorMessage } from '@/lib/errors'
import { dotJoin, formatDate, formatRs, todayPK } from '@/lib/format'
import { useMembers, usePhotoUrls, type MemberListRow } from './api'
import { useFeeReminder } from './hooks'
import { payPromise } from './late'
import {
  MEMBER_FILTERS,
  MEMBER_SORTS,
  matchesFilter,
  matchesSearch,
  memberBadge,
  sortMembers,
  type MemberFilter,
  type MemberSort,
} from './lib'

/** §7.2.3 Members: search, filter pills, sort, status + days left. */
export default function MembersPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { gym, readOnly } = useOwnerGym()
  const members = useMembers(gym.id)
  const [params, setParams] = useSearchParams()
  const filter = (MEMBER_FILTERS as readonly string[]).includes(params.get('filter') ?? '')
    ? (params.get('filter') as MemberFilter)
    : 'all'
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<MemberSort>('name')

  const all = members.data
  const photos = usePhotoUrls(gym.id, all?.map((m) => m.photo_url) ?? [])

  const counts = useMemo(() => {
    const c = Object.fromEntries(MEMBER_FILTERS.map((f) => [f, 0])) as Record<MemberFilter, number>
    for (const m of all ?? []) for (const f of MEMBER_FILTERS) if (matchesFilter(m, f)) c[f]++
    return c
  }, [all])

  const visible = useMemo(
    () =>
      sortMembers(
        (all ?? []).filter((m) => matchesFilter(m, filter) && matchesSearch(m, query)),
        sort,
      ),
    [all, filter, query, sort],
  )

  const feeReminder = useFeeReminder()
  const canRemind = filter === 'unpaid' || filter === 'dues' || filter === 'promised'

  const today = todayPK()

  const setFilter = (f: MemberFilter) =>
    setParams(f === 'all' ? {} : { filter: f }, { replace: true })

  const subline = (m: MemberListRow) => {
    const p = m.active ? payPromise(m, today) : null
    if (p) {
      return t(p.missed ? 'members.payLater.missedShort' : 'members.payLater.promisedShort', {
        date: formatDate(p.date, 'd MMM'),
      })
    }
    if (!m.plan_name || !m.end_date) return t('members.noPlan')
    if (m.days_left !== null && m.days_left >= 0) {
      return dotJoin(m.plan_name, t('status.daysLeft', { count: m.days_left }))
    }
    return dotJoin(m.plan_name, t('members.endedOn', { date: formatDate(m.end_date, 'd MMM') }))
  }

  return (
    <>
      <PageHeader
        title={t('members.title')}
        subtitle={all ? t('members.count', { count: counts.all }) : undefined}
        action={
          !readOnly && (
            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                size="icon"
                aria-label={t('setup.import.pageTitle')}
                title={t('setup.import.pageTitle')}
                onClick={() => void navigate('/app/members/import')}
              >
                <FileSpreadsheet size={18} aria-hidden="true" />
              </Button>
              <Button size="md" onClick={() => void navigate('/app/members/new')}>
                <UserPlus size={18} aria-hidden="true" />
                <span className="hidden sm:inline">{t('actions.addMember')}</span>
                <span className="sr-only sm:hidden">{t('actions.addMember')}</span>
              </Button>
            </div>
          )
        }
      />

      <div className="flex flex-col gap-3">
        <Field
          label={t('members.searchLabel')}
          className="[&>label]:sr-only"
          type="search"
          placeholder={t('members.searchPlaceholder')}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          trailing={<Search aria-hidden="true" />}
        />
        <FilterChips
          label={t('members.filter')}
          value={filter}
          onChange={setFilter}
          options={MEMBER_FILTERS.map((f) => ({
            value: f,
            label: t(`members.filters.${f}`),
            count: counts[f],
          }))}
        />
      </div>

      {members.isPending && <p className="text-body text-ink-3">{t('common.loading')}</p>}
      {members.isLoadingError && <FormError message={errorMessage(members.error)} />}

      {all && all.length === 0 && (
        <Card>
          <EmptyState
            icon={Users}
            title={t('empty.noMembers')}
            body={t('empty.noMembersBody')}
            action={
              !readOnly && (
                <div className="flex flex-wrap justify-center gap-3">
                  <Button onClick={() => void navigate('/app/members/new')}>
                    <UserPlus size={18} aria-hidden="true" />
                    {t('empty.addFirst')}
                  </Button>
                  <Button variant="secondary" onClick={() => void navigate('/app/members/import')}>
                    <FileSpreadsheet size={18} aria-hidden="true" />
                    {t('setup.import.pageTitle')}
                  </Button>
                </div>
              )
            }
          />
        </Card>
      )}

      {all && all.length > 0 && (
        <Card className="px-4 py-2">
          <div className="flex items-center justify-between gap-3 border-b border-border py-2">
            <p className="text-caption text-ink-3">
              {t('members.shown', { count: visible.length })}
            </p>
            <SelectField
              label={t('members.sort')}
              className="w-40 [&>label]:sr-only"
              value={sort}
              onChange={(e) => setSort(e.target.value as MemberSort)}
            >
              {MEMBER_SORTS.map((s) => (
                <option key={s} value={s}>
                  {t(`members.sorts.${s}`)}
                </option>
              ))}
            </SelectField>
          </div>
          {visible.length === 0 ? (
            <p className="py-8 text-center text-body text-ink-3">{t('members.noMatch')}</p>
          ) : (
            <ul className="divide-y divide-border">
              {visible.map((m) => (
                <li key={m.id} className="flex items-center gap-2">
                  <MemberRow
                    className="min-w-0 flex-1"
                    name={m.full_name}
                    photoUrl={m.photo_url ? photos.data?.[m.photo_url] : null}
                    subline={subline(m)}
                    onClick={() => void navigate(`/app/members/${m.id}`)}
                    trailing={
                      <div className="flex flex-col items-end gap-0.5">
                        <StatusBadge
                          status={memberBadge(m)}
                          label={!m.active ? t('members.filters.archived') : undefined}
                        />
                        {m.dues > 0 && (
                          <span className="text-caption text-warning num">
                            {t('members.due', { amount: formatRs(m.dues) })}
                          </span>
                        )}
                        {m.active && m.is_inactive && m.status !== 'expired' && (
                          <StatusBadge status="inactive" />
                        )}
                      </div>
                    }
                  />
                  {canRemind && m.phone && (
                    <WhatsAppButton
                      round
                      phone={m.phone}
                      text={feeReminder(m).text}
                      label={t('members.remindName', { name: m.full_name })}
                    />
                  )}
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}
    </>
  )
}
