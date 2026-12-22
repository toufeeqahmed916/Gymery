import {
  Bell,
  ChartPie,
  Clock3,
  ScanLine,
  UserPlus,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { Avatar } from '@/components/shared/Avatar'
import { EmptyState } from '@/components/shared/Misc'
import { QuickActions } from '@/components/shared/QuickActions'
import { Card } from '@/components/ui/card'
import { useOwnerGym } from '@/features/app/owner'
import { useMembers } from '@/features/members/api'
import { matchesFilter, type MemberFilter } from '@/features/members/lib'
import { formatNumber } from '@/lib/format'

/** Interim Home: gym brand, quick actions, member counts. Full dashboard = Phase 7. */
export default function HomePage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { gym, readOnly } = useOwnerGym()
  const members = useMembers(gym.id)
  const soon = () => undefined

  const count = (f: MemberFilter) => members.data?.filter((m) => matchesFilter(m, f)).length ?? 0
  const tiles: { filter: MemberFilter; label: string; icon: LucideIcon }[] = [
    { filter: 'active', label: t('members.filters.active'), icon: Users },
    { filter: 'expiring', label: t('members.filters.expiring'), icon: Clock3 },
    { filter: 'dues', label: t('members.filters.dues'), icon: Wallet },
  ]

  return (
    <>
      <header className="flex items-center gap-3">
        <Avatar name={gym.name} src={gym.logo_url} size={44} className="rounded-2xl" />
        <div className="min-w-0">
          <p className="text-caption text-ink-3">{t('home.greeting')}</p>
          <h1 dir="auto" className="truncate font-display text-h1 text-ink rtl:text-end">
            {gym.name}
          </h1>
        </div>
      </header>

      <QuickActions
        actions={[
          {
            key: 'add',
            label: t('actions.addMember'),
            icon: UserPlus,
            onClick: readOnly ? soon : () => void navigate('/app/members/new'),
          },
          { key: 'fee', label: t('actions.collectFee'), icon: Wallet, onClick: soon },
          { key: 'checkin', label: t('actions.checkIn'), icon: ScanLine, onClick: soon },
          { key: 'reminders', label: t('actions.reminders'), icon: Bell, onClick: soon },
        ]}
      />

      <div className="grid grid-cols-3 gap-3">
        {tiles.map(({ filter, label, icon: Icon }) => (
          <button
            key={filter}
            type="button"
            onClick={() => void navigate(`/app/members?filter=${filter}`)}
            className="flex flex-col items-start gap-2 rounded-card bg-surface p-4 text-start shadow-card"
          >
            <span className="grid size-9 place-items-center rounded-full bg-primary-soft text-accent-strong">
              <Icon size={18} aria-hidden="true" />
            </span>
            <span className="font-brand text-h1 font-bold text-ink num">
              {members.data ? formatNumber(count(filter)) : '–'}
            </span>
            <span className="text-caption text-ink-3">{label}</span>
          </button>
        ))}
      </div>

      <Card>
        <EmptyState
          icon={ChartPie}
          title={t('app.dashboardSoon')}
          body={t('app.dashboardSoonBody')}
        />
      </Card>
    </>
  )
}
