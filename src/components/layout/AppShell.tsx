import {
  ChartPie,
  Eye,
  House,
  Menu,
  ReceiptText,
  ScanLine,
  UserPlus,
  UserRoundSearch,
  Users,
  Wallet,
  X,
  type LucideIcon,
} from 'lucide-react'
import { lazy, Suspense, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Outlet, useLocation, useNavigate } from 'react-router'
import { Avatar } from '@/components/shared/Avatar'
import { Sheet } from '@/components/ui/dialog'
import { useOwnerGym } from '@/features/app/owner'
import { stopSupport } from '@/features/auth/session'
import { cn } from '@/lib/cn'
import { OfflineBanner } from '@/offline/OfflineBanner'
import { useQueueSync } from '@/offline/queue'
import { BottomNav } from './BottomNav'
import { Sidebar } from './Sidebar'
import { SubscriptionBanner } from './SubscriptionBanner'

const OfflineWarmup = lazy(() => import('@/offline/OfflineWarmup'))

type NavKey = 'home' | 'members' | 'insights' | 'more'

const PATHS: Record<NavKey, string> = {
  home: '/app',
  members: '/app/members',
  insights: '/app/insights',
  more: '/app/more',
}

function activeNav(pathname: string): NavKey {
  if (pathname.startsWith('/app/members')) return 'members'
  if (pathname.startsWith('/app/insights')) return 'insights'
  if (pathname === '/app' || pathname === '/app/') return 'home'
  return 'more'
}

/** Owner app (§7.2): bottom nav + "+" sheet on phones, sidebar on desktop. */
export default function AppShell() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const { gym, support, readOnly } = useOwnerGym()
  const [addOpen, setAddOpen] = useState(false)
  const value = activeNav(pathname)
  // Offline items only replay for the signed-in owner (never in support mode).
  useQueueSync(gym.id, !support)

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
  ] as const satisfies { value: NavKey; label: string; icon: LucideIcon }[]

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
        items={[...items]}
        value={value}
        onChange={go}
        className="sticky top-0 hidden h-dvh shrink-0 lg:flex"
        footer={
          <div className="flex items-center gap-2.5 rounded-tile bg-surface-2 p-3">
            <Avatar name={gym.name} src={gym.logo_url} size={36} className="rounded-xl" />
            <p dir="auto" className="min-w-0 flex-1 truncate text-body font-semibold text-ink">
              {gym.name}
            </p>
          </div>
        }
      />

      <div className="min-w-0 flex-1">
        {support && (
          <output className="sticky top-0 z-30 flex items-center gap-2 bg-brand-900 px-4 py-2 text-caption text-white">
            <Eye size={16} aria-hidden="true" className="shrink-0" />
            <span className="min-w-0 flex-1 truncate">
              {t('app.supportBanner', { gym: gym.name })}
            </span>
            <button
              type="button"
              onClick={() => {
                stopSupport()
                navigate(`/admin/gyms/${gym.id}`)
              }}
              className="inline-flex min-h-9 items-center gap-1 rounded-full bg-white/15 px-3 font-semibold hover:bg-white/25"
            >
              <X size={14} aria-hidden="true" />
              {t('app.exitSupport')}
            </button>
          </output>
        )}

        <main className="mx-auto flex max-w-[1200px] flex-col gap-5 px-5 pt-5 pb-32 lg:px-8 lg:pb-12">
          {!support && <SubscriptionBanner gym={gym} />}
          {!support && <OfflineBanner gymId={gym.id} />}
          <Outlet />
        </main>
        {warm && !support && (
          <Suspense fallback={null}>
            <OfflineWarmup gymId={gym.id} canWrite={!readOnly} />
          </Suspense>
        )}
      </div>

      <BottomNav
        items={items}
        value={value}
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
