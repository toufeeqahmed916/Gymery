import { Bell, TrendingDown, TrendingUp } from 'lucide-react'
import { motion } from 'framer-motion'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/cn'
import { AmountDisplay } from './AmountDisplay'

export type HeroStat = {
  label: string
  value: string
  /** Short delta caption, e.g. "+2 vs yesterday". Direction tints the arrow. */
  delta?: { text: string; direction: 'up' | 'down' | 'flat' }
}

/**
 * Home hero (ref 1 left): plum gradient, greeting + month pill, "Collected
 * this month", big amount, expected line, progress, and a 3-stat strip.
 */
export function HeroCard({
  greeting,
  title,
  monthLabel,
  label,
  amount,
  subline,
  progress,
  stats,
  countUp = true,
  onBell,
  bellCount = 0,
  bellLabel,
  className,
}: {
  greeting: string
  title: string
  monthLabel: string
  label: string
  amount: number
  subline: string
  progress: number
  stats: [HeroStat, HeroStat, HeroStat]
  countUp?: boolean
  /** Bell opens the messages queue; the dot shows how many are waiting. */
  onBell?: () => void
  bellCount?: number
  bellLabel?: string
  className?: string
}) {
  const { t } = useTranslation()
  return (
    <section
      className={cn(
        'relative overflow-hidden rounded-hero bg-gradient-hero p-5 text-white shadow-hero',
        className,
      )}
    >
      {/* Soft ring decoration */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -end-16 -top-20 size-56 rounded-full border-[28px] border-white/[0.05]"
      />

      <header className="relative flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-caption text-white/70">{greeting}</p>
          <p className="truncate text-title text-white">{title}</p>
        </div>
        <div className="flex items-center gap-2">
          <span className="rounded-full px-3 py-1.5 text-caption whitespace-nowrap text-white/90 glass-panel">
            {monthLabel}
          </span>
          <button
            type="button"
            onClick={onBell}
            aria-label={bellLabel ?? t('common.notifications')}
            className="relative grid size-11 place-items-center rounded-full text-white glass-panel"
          >
            <Bell size={19} aria-hidden="true" />
            {bellCount > 0 && (
              <span className="absolute -end-0.5 -top-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-white px-1 text-[11px] font-bold text-brand-900 num">
                {bellCount > 99 ? '99+' : bellCount}
              </span>
            )}
          </button>
        </div>
      </header>

      <div className="relative mt-6 text-center">
        <p className="text-micro text-white/70 uppercase">{label}</p>
        <AmountDisplay value={amount} size="xl" countUp={countUp} className="mt-1 block" />
        <p className="mt-1 text-caption text-white/75">{subline}</p>
        <div
          className="mx-auto mt-3 h-1.5 w-40 overflow-hidden rounded-full bg-white/15"
          aria-hidden="true"
        >
          <motion.div
            className="h-full rounded-full bg-white"
            initial={{ width: 0 }}
            animate={{ width: `${Math.min(progress, 1) * 100}%` }}
            transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
          />
        </div>
      </div>

      <dl className="relative mt-5 grid grid-cols-3 rounded-tile py-3 glass-panel">
        {stats.map((s, i) => (
          <div
            key={s.label}
            className={cn(
              'flex flex-col items-center gap-0.5 px-2 text-center',
              i > 0 && 'border-s border-white/12',
            )}
          >
            <dt className="text-[10px] leading-3 font-semibold tracking-[0.04em] text-white/65 uppercase">
              {s.label}
            </dt>
            <dd className="font-brand text-h2 font-bold text-white num">{s.value}</dd>
            {s.delta && (
              <dd className="flex items-center gap-0.5 text-[10px] leading-3 text-white/70">
                {s.delta.direction === 'up' && <TrendingUp size={11} aria-hidden="true" />}
                {s.delta.direction === 'down' && <TrendingDown size={11} aria-hidden="true" />}
                {s.delta.text}
              </dd>
            )}
          </div>
        ))}
      </dl>
    </section>
  )
}
