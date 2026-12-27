import {
  CalendarCheck,
  ChevronRight,
  LogOut,
  QrCode,
  ReceiptText,
  Settings,
  ShieldCheck,
  Tags,
  UserRoundCog,
  UserRoundSearch,
  Wallet,
  type LucideIcon,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { PageHeader } from '@/components/layout/PageHeader'
import { LanguageToggle } from '@/components/shared/LanguageToggle'
import { ThemeToggle } from '@/components/shared/ThemeToggle'
import { Card } from '@/components/ui/card'
import { cn } from '@/lib/cn'
import { useOwnerGym } from '@/features/app/owner'
import { signOut } from '@/features/auth/session'

/** "More" tab: every other screen; language, theme, sign out. */
export default function MorePage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { isAdmin } = useOwnerGym()

  // `side`: already in the side panel on a computer, so listed here on phones only
  const items: { key: string; label: string; icon: LucideIcon; to?: string; side?: true }[] = [
    { key: 'payments', label: t('payments.title'), icon: Wallet, to: '/app/payments', side: true },
    { key: 'leads', label: t('leads.title'), icon: UserRoundSearch, to: '/app/leads' },
    {
      key: 'expenses',
      label: t('expenses.title'),
      icon: ReceiptText,
      to: '/app/expenses',
      side: true,
    },
    {
      key: 'attendance',
      label: t('attendance.title'),
      icon: CalendarCheck,
      to: '/app/attendance',
      side: true,
    },
    { key: 'plans', label: t('plans.title'), icon: Tags, to: '/app/plans' },
    { key: 'trainers', label: t('app.trainers'), icon: UserRoundCog, to: '/app/trainers' },
    { key: 'qr', label: t('app.qrCards'), icon: QrCode, to: '/app/qr-cards' },
    { key: 'settings', label: t('nav.settings'), icon: Settings, to: '/app/settings' },
    ...(isAdmin
      ? [{ key: 'admin', label: t('app.adminPanel'), icon: ShieldCheck, to: '/admin' }]
      : []),
  ]

  return (
    <>
      <PageHeader title={t('nav.more')} />
      <Card className="flex flex-col px-3 py-2">
        {items.map(({ key, label, icon: Icon, to, side }) => (
          <button
            key={key}
            type="button"
            disabled={!to}
            onClick={() => to && void navigate(to)}
            className={cn(
              'flex min-h-14 items-center gap-3 rounded-tile px-2 text-start hover:bg-surface-2 disabled:opacity-55 disabled:hover:bg-transparent',
              side && 'lg:hidden',
            )}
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

      <button
        type="button"
        onClick={() => void signOut().then(() => navigate('/login', { replace: true }))}
        className="btn-3d btn-3d-secondary inline-flex h-[52px] items-center justify-center gap-2 rounded-control text-title font-semibold text-danger"
      >
        <LogOut size={18} aria-hidden="true" className="rtl:rotate-180" />
        {t('auth.signOut')}
      </button>
      <p className="text-center text-caption text-ink-3">{t('app.poweredBy')}</p>
    </>
  )
}
