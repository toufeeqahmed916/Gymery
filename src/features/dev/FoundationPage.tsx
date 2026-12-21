import { Moon, Sun } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Logo } from '@/components/brand/Logo'
import { LanguageToggle } from '@/components/shared/LanguageToggle'
import { useTheme } from '@/hooks/use-theme'
import { cn } from '@/lib/cn'
import { formatDate, formatRs, splitAmount } from '@/lib/format'

// Temporary Phase 0 page: proves tokens, fonts, i18n/RTL, dark mode and
// formatting work. Replaced by the /dev/ui component kit in Phase 1.

const SAMPLE = { collected: 248600, expected: 350000, daysLeft: 9 }

const statuses = [
  { key: 'active', dot: 'bg-success', chip: 'bg-success-soft text-success' },
  { key: 'expiring', dot: 'bg-warning', chip: 'bg-warning-soft text-warning' },
  { key: 'expired', dot: 'bg-danger', chip: 'bg-danger-soft text-danger' },
  { key: 'frozen', dot: 'bg-info', chip: 'bg-info-soft text-info' },
] as const

const purples = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950] as const
const purpleBg: Record<(typeof purples)[number], string> = {
  50: 'bg-purple-50',
  100: 'bg-purple-100',
  200: 'bg-purple-200',
  300: 'bg-purple-300',
  400: 'bg-purple-400',
  500: 'bg-purple-500',
  600: 'bg-purple-600',
  700: 'bg-purple-700',
  800: 'bg-purple-800',
  900: 'bg-purple-900',
  950: 'bg-purple-950',
}

export default function FoundationPage() {
  const { t } = useTranslation()
  const { theme, setTheme } = useTheme()
  const [now] = useState(() => new Date())
  const amount = splitAmount(SAMPLE.collected)
  const percent = Math.round((SAMPLE.collected / SAMPLE.expected) * 100)

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-4 px-5 pt-5 pb-10">
      <header className="flex items-center justify-between gap-3">
        <Logo />
        <div className="flex items-center gap-2">
          <LanguageToggle />
          <button
            type="button"
            onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
            aria-label={`${t('common.theme')}: ${theme === 'dark' ? t('common.dark') : t('common.light')}`}
            className="grid size-11 place-items-center rounded-full bg-surface text-ink-2 shadow-card"
          >
            {theme === 'dark' ? <Moon size={20} /> : <Sun size={20} />}
          </button>
        </div>
      </header>

      <span className="self-start rounded-full bg-primary-soft px-3 py-1 text-caption text-primary">
        {t('foundation.badge')}
      </span>

      {/* Hero preview */}
      <section className="rounded-hero bg-gradient-hero p-5 text-white shadow-hero">
        <p className="text-micro text-white/75 uppercase">{t('foundation.heroLabel')}</p>
        <p className="mt-2 font-display text-display-xl num">
          Rs {amount.head}
          <span className="opacity-60">{amount.tail}</span>
        </p>
        <p className="mt-1 text-caption text-white/80">
          {t('foundation.heroSub', {
            expected: formatRs(SAMPLE.expected),
            percent,
            days: SAMPLE.daysLeft,
          })}
        </p>
      </section>

      {/* Fonts + status */}
      <section className="rounded-card bg-surface p-5 shadow-card">
        <h2 className="font-display text-h2">{t('foundation.fontsTitle')}</h2>
        <p className="mt-1 text-ink-2">{t('foundation.fontsBody')}</p>
        <p className="mt-1 text-caption text-ink-3">
          {t('foundation.today', { date: formatDate(now, 'EEE, d MMM yyyy · h:mm a') })}
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          {statuses.map((s) => (
            <span
              key={s.key}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-caption',
                s.chip,
              )}
            >
              <span className={cn('size-1.5 rounded-full', s.dot)} aria-hidden="true" />
              {t(`status.${s.key}`)}
            </span>
          ))}
        </div>
      </section>

      {/* Purple scale */}
      <section className="flex overflow-hidden rounded-tile shadow-card" aria-hidden="true">
        {purples.map((p) => (
          <div key={p} className={cn('h-10 flex-1', purpleBg[p])} />
        ))}
      </section>

      <button
        type="button"
        className="min-h-[52px] w-full rounded-control bg-gradient-hero text-title text-white shadow-hero transition-transform duration-150 active:scale-[0.98]"
      >
        {t('foundation.primaryAction')}
      </button>

      <p className="mt-auto text-center text-caption text-ink-3">{t('app.poweredBy')}</p>
    </main>
  )
}
