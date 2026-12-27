import {
  CalendarCheck,
  ChartPie,
  ChevronRight,
  House,
  Menu,
  ReceiptText,
  ScanLine,
  ShieldCheck,
  UserPlus,
  UserRoundSearch,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react'
import { lazy, Suspense, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Outlet, useLocation, useNavigate } from 'react-router'
import { Avatar } from '@/components/shared/Avatar'
import { Sheet } from '@/components/ui/dialog'
import { useOwnerGym } from '@/features/app/owner'
import { cn } from '@/lib/cn'
import { OfflineBanner } from '@/offline/OfflineBanner'
import { useQueueSync } from '@/offline/queue'
import { BottomNav } from './BottomNav'
import { Sidebar } from './Sidebar'
import { SubscriptionBanner } from './SubscriptionBanner'

const OfflineWarmup = lazy(() => import('@/offline/OfflineWarmup'))

type TabKey = 'home' | 'members' | 'insights' | 'more'
/** The side panel has room for more pages than the phone's bottom bar. */
type NavKey = TabKey | 'payments' | 'attendance' | 'expenses' | 'settings'

const PATHS: Record<NavKey, string> = {
  home: '/app',
  members: '/app/members',
  payments: '/app/payments',
  attendance: '/app/attendance',
  expenses: '/app/expenses',
  insights: '/app/insights',
  settings: '/app/settings',
  more: '/app/more',
}

function activeNav(pathname: string): NavKey {
  if (pathname.startsWith('/app/members')) return 'members'
  if (pathname.startsWith('/app/payments')) return 'payments'
  if (pathname.startsWith('/app/attendance')) return 'attendance'
  if (pathname.startsWith('/app/expenses')) return 'expenses'
  if (pathname.startsWith('/app/insights')) return 'insights'
  if (pathname.startsWith('/app/settings')) return 'settings'
  if (pathname === '/app' || pathname === '/app/') return 'home'
  return 'more'
}

/** Owner app (§7.2): bottom nav + "+" sheet on phones, sidebar on desktop. */
export default function AppShell() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const { gym, isAdmin, readOnly } = useOwnerGym()
  const [addOpen, setAddOpen] = useState(false)
  const value = activeNav(pathname)
  useQueueSync(gym.id, true)

  // After the first screen has settled, save the everyday lists for offline use.
  const [warm, setWarm] = useState(false)
  useEffect(() => {
    const id = window.setTimeout(() => setWarm(navigator.onLine), 4_000)
    return () => window.clearTimeout(id)
  }, [])

  const items = [
    { value: 'home', label: t('nav.home'), icon: House },
    { value: 'members', label: t('nav.members'), icon: Users },
    { value: 'insights', label: t('nav.insights'), icon: ChartPie },
    { value: 'more', label: t('nav.more'), icon: Menu },
  ] as const satisfies { value: TabKey; label: string; icon: LucideIcon }[]
  const [home, members, insights, more] = items
  const tab = items.some((i) => i.value === value) ? (value as TabKey) : 'more'
  const sideItems: { value: NavKey; label: string; icon: LucideIcon }[] = [
    home,
    members,
    { value: 'payments', label: t('payments.title'), icon: Wallet },
    { value: 'attendance', label: t('attendance.title'), icon: CalendarCheck },
    { value: 'expenses', label: t('expenses.title'), icon: ReceiptText },
    insights,
    more,
  ]

  const go = (key: NavKey) => navigate(PATHS[key])

  const addActions: { key: string; label: string; icon: LucideIcon; to?: string }[] = [
    { key: 'member', label: t('actions.addMember'), icon: UserPlus, to: '/app/members/new' },
    { key: 'fee', label: t('actions.collectFee'), icon: Wallet, to: '/app/fee' },
    { key: 'checkin', label: t('app.checkInMode'), icon: ScanLine, to: '/app/checkin' },
    { key: 'lead', label: t('app.addLead'), icon: UserRoundSearch, to: '/app/leads?add=1' },
    { key: 'expense', label: t('app.addExpense'), icon: ReceiptText, to: '/app/expenses/new' },
  ]

  return (
    <div className="min-h-dvh bg-bg lg:flex">
      <Sidebar
        items={sideItems}
        value={value}
        onChange={go}
        className="sticky top-0 hidden h-dvh shrink-0 lg:flex"
        footer={
          <div className="flex flex-col gap-3">
            {isAdmin && (
              <button
                type="button"
                onClick={() => navigate('/admin')}
                className="flex min-h-11 items-center gap-3 rounded-control px-3 text-body font-semibold text-ink-2 transition-colors hover:bg-surface-2"
              >
                <ShieldCheck size={20} strokeWidth={1.9} aria-hidden="true" />
                {t('app.adminPanel')}
              </button>
            )}
            <button
              type="button"
              onClick={() => go('settings')}
              aria-label={`${gym.name}: ${t('nav.settings')}`}
              aria-current={value === 'settings' ? 'page' : undefined}
              className={cn(
                'flex items-center gap-2.5 rounded-tile p-3 text-start transition-colors hover:bg-primary-soft',
                value === 'settings' ? 'bg-primary-soft' : 'bg-surface-2',
              )}
            >
              <Avatar name={gym.name} src={gym.logo_url} size={36} className="rounded-xl" />
              <p dir="auto" className="min-w-0 flex-1 truncate text-body font-semibold text-ink">
                {gym.name}
              </p>
              <ChevronRight
                size={18}
                className="shrink-0 text-ink-3 rtl:rotate-180"
                aria-hidden="true"
              />
            </button>
          </div>
        }
      />

      <div className="min-w-0 flex-1">
        <main className="mx-auto flex max-w-[1200px] flex-col gap-5 px-5 pt-5 pb-32 lg:px-8 lg:pb-12">
          <SubscriptionBanner gym={gym} />
          <OfflineBanner gymId={gym.id} />
          <Outlet />
        </main>
        {warm && (
          <Suspense fallback={null}>
            <OfflineWarmup gymId={gym.id} canWrite={!readOnly} />
          </Suspense>
        )}
      </div>

      <BottomNav
        items={items}
        value={tab}
        onChange={go}
        onAdd={() => setAddOpen(true)}
        className="lg:hidden"
      />

      <Sheet open={addOpen} onClose={() => setAddOpen(false)} title={t('app.addTitle')}>
        {readOnly && <p className="text-body text-ink-3">{t('app.readOnlyHint')}</p>}
        <ul className="flex flex-col gap-1">
          {addActions.map(({ key, label, icon: Icon, to }) => {
            const disabled = !to || readOnly
            return (
              <li key={key}>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => {
                    setAddOpen(false)
                    if (to) navigate(to)
                  }}
                  className={cn(
                    'flex min-h-14 w-full items-center gap-3 rounded-tile px-2 text-start transition-colors',
                    disabled ? 'opacity-55' : 'hover:bg-surface-2',
                  )}
                >
                  <span className="grid size-10 place-items-center rounded-full bg-primary-soft text-accent-strong">
                    <Icon size={20} aria-hidden="true" />
                  </span>
                  <span className="flex-1 text-title text-ink">{label}</span>
                  {!to && <span className="text-caption text-ink-3">{t('app.soon')}</span>}
                </button>
              </li>
            )
          })}
        </ul>
      </Sheet>
    </div>
  )
}
