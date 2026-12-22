import {
  CalendarCheck,
  ChartPie,
  ChevronRight,
  LogOut,
  QrCode,
  Settings,
  Tags,
  UserRoundCog,
  Wallet,
  type LucideIcon,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { PageHeader } from '@/components/layout/PageHeader'
import { LanguageToggle } from '@/components/shared/LanguageToggle'
import { ThemeToggle } from '@/components/shared/ThemeToggle'
import { Card } from '@/components/ui/card'
import { useOwnerGym } from '@/features/app/owner'
import { signOut } from '@/features/auth/session'
import { EmptyState } from '@/components/shared/Misc'

/** "More" tab: plans and (later) settings, trainers, QR cards; language, theme, sign out. */
export default function MorePage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { support } = useOwnerGym()

  const items: { key: string; label: string; icon: LucideIcon; to?: string }[] = [
    { key: 'payments', label: t('payments.title'), icon: Wallet, to: '/app/payments' },
    { key: 'attendance', label: t('attendance.title'), icon: CalendarCheck, to: '/app/attendance' },
    { key: 'plans', label: t('plans.title'), icon: Tags, to: '/app/plans' },
    { key: 'trainers', label: t('app.trainers'), icon: UserRoundCog },
    { key: 'qr', label: t('app.qrCards'), icon: QrCode, to: '/app/qr-cards' },
    { key: 'settings', label: t('nav.settings'), icon: Settings, to: '/app/settings' },
  ]

  return (
    <>
      <PageHeader title={t('nav.more')} />
      <Card className="flex flex-col px-3 py-2">
        {items.map(({ key, label, icon: Icon, to }) => (
          <button
            key={key}
            type="button"
            disabled={!to}
            onClick={() => to && void navigate(to)}
            className="flex min-h-14 items-center gap-3 rounded-tile px-2 text-start hover:bg-surface-2 disabled:opacity-55 disabled:hover:bg-transparent"
          >
            <span className="grid size-10 place-items-center rounded-full bg-primary-soft text-accent-strong">
              <Icon size={20} aria-hidden="true" />
            </span>
            <span className="flex-1 text-title text-ink">{label}</span>
            {to ? (
              <ChevronRight size={18} className="text-ink-3 rtl:rotate-180" aria-hidden="true" />
            ) : (
              <span className="text-caption text-ink-3">{t('app.soon')}</span>
            )}
          </button>
        ))}
      </Card>

      <Card className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-3">
          <span className="text-title text-ink">{t('common.language')}</span>
          <LanguageToggle />
        </div>
        <div className="flex items-center justify-between gap-3">
          <span className="text-title text-ink">{t('common.theme')}</span>
          <ThemeToggle />
        </div>
      </Card>

      {!support && (
        <button
          type="button"
          onClick={() => void signOut().then(() => navigate('/login', { replace: true }))}
          className="btn-3d btn-3d-secondary inline-flex h-[52px] items-center justify-center gap-2 rounded-control text-title font-semibold text-danger"
        >
          <LogOut size={18} aria-hidden="true" className="rtl:rotate-180" />
          {t('auth.signOut')}
        </button>
      )}
      <p className="text-center text-caption text-ink-3">{t('app.poweredBy')}</p>
    </>
  )
}

export function InsightsPage() {
  const { t } = useTranslation()
  return (
    <>
      <PageHeader title={t('nav.insights')} />
      <Card>
        <EmptyState
          icon={ChartPie}
          title={t('app.insightsSoon')}
          body={t('app.insightsSoonBody')}
        />
      </Card>
    </>
  )
}
