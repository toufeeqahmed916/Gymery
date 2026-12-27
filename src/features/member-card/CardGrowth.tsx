import { Apple, Dumbbell, Flame, TrendingDown, UserRound } from 'lucide-react'
import { endOfMonth, format, getDay, parseISO, startOfMonth, eachDayOfInterval } from 'date-fns'
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/cn'
import { readBlocks } from '@/lib/blocks'
import { dotJoin, formatDate } from '@/lib/format'
import type { MemberCard } from './api'

/** Member card phase 2 (§7.4): streak, attendance, workout, diet, progress, PT left. */
export function CardGrowth({ card }: { card: MemberCard }) {
  return (
    <>
      {card.today && <StreakCard card={card} today={card.today} />}
      {card.pt && card.pt.length > 0 && <PtLeft pt={card.pt} />}
      {card.workout && <Workout plan={card.workout} />}
      {card.diet && <Diet plan={card.diet} />}
      {card.progress && card.progress.length > 0 && <Progress rows={card.progress} />}
    </>
  )
}

function Box({
  icon: Icon,
  title,
  children,
}: {
  icon: typeof Flame
  title: string
  children: ReactNode
}) {
  return (
    <section className="rounded-card border border-border bg-surface p-5">
      <h2 className="mb-3 flex items-center gap-2 font-display text-h2 text-ink">
        <Icon size={19} aria-hidden="true" className="text-accent-strong" />
        {title}
      </h2>
      {children}
    </section>
  )
}

function StreakCard({ card, today }: { card: MemberCard; today: string }) {
  const { t } = useTranslation()
  const visited = new Set(card.attendance ?? [])
  const off = new Set(card.gym.weekly_off ?? [])
  const days = eachDayOfInterval({
    start: startOfMonth(parseISO(today)),
    end: endOfMonth(parseISO(today)),
  })
  const streak = card.member.streak

  return (
    <Box icon={Flame} title={t('card.streakTitle')}>
      <div className="flex items-center gap-4">
        <div className="flex size-16 shrink-0 flex-col items-center justify-center rounded-full bg-gradient-dark-hero text-white">
          <span className="font-brand text-h1 leading-none font-bold num">{streak}</span>
          <span className="text-[10px] text-white/70 uppercase">
            {t('card.days', { count: streak })}
          </span>
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-title text-ink">
            {streak > 0 ? t('card.streakOn', { count: streak }) : t('card.streakStart')}
          </p>
          <p className="text-caption text-ink-3">
            {t('card.visitsThisMonth', { count: visited.size })}
          </p>
        </div>
      </div>
      <ul
        className="mt-4 grid grid-cols-7 gap-1.5"
        dir="ltr"
        aria-label={t('card.attendanceLabel', { count: visited.size })}
      >
        {days.map((d) => {
          const key = format(d, 'yyyy-MM-dd')
          const went = visited.has(key)
          const isOff = off.has(getDay(d))
          const future = key > today
          return (
            <li
              key={key}
              title={formatDate(d, 'EEE d MMM')}
              className={cn(
                'flex aspect-square items-center justify-center rounded-lg text-[11px] font-semibold num',
                went
                  ? 'bg-accent-strong text-white dark:text-brand-900'
                  : isOff
                    ? 'border border-dashed border-border text-ink-3'
                    : future
                      ? 'text-ink-3'
                      : 'bg-surface-2 text-ink-3',
                key === today && 'ring-2 ring-brand-400',
              )}
            >
              {format(d, 'd')}
              <span className="sr-only">{went ? ` ${t('card.visited')}` : ''}</span>
            </li>
          )
        })}
      </ul>
    </Box>
  )
}

function PtLeft({ pt }: { pt: NonNullable<MemberCard['pt']> }) {
  const { t } = useTranslation()
  return (
    <Box icon={UserRound} title={t('card.ptTitle')}>
      <ul className="flex flex-col gap-3">
        {pt.map((p, i) => {
          const left = p.sessions_total - p.sessions_used
          return (
            <li key={i}>
              <div className="flex items-baseline justify-between gap-2">
                <p dir="auto" className="min-w-0 truncate text-body font-semibold text-ink">
                  {p.name}
                  {p.trainer && <span className="font-normal text-ink-3"> · {p.trainer}</span>}
                </p>
                <p className="shrink-0 text-body text-ink num">
                  {t('card.ptLeft', { count: left })}
                </p>
              </div>
              <div
                className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-2"
                aria-hidden="true"
              >
                <div
                  className="h-full rounded-full bg-accent-strong"
                  style={{ width: `${(p.sessions_used / Math.max(p.sessions_total, 1)) * 100}%` }}
                />
              </div>
              {p.end_date && (
                <p className="mt-1 text-caption text-ink-3">
                  {t('pt.validTill', { date: formatDate(p.end_date, 'd MMM') })}
                </p>
              )}
            </li>
          )
        })}
      </ul>
    </Box>
  )
}

function Workout({ plan }: { plan: NonNullable<MemberCard['workout']> }) {
  const { t } = useTranslation()
  const days = readBlocks(plan.days)
  const [open, setOpen] = useState(0)
  return (
    <Box icon={Dumbbell} title={t('card.workoutTitle')}>
      <p dir="auto" className="mb-3 text-caption text-ink-3">
        {plan.name}
      </p>
      {days.length > 1 && (
        <div className="-mx-1 mb-3 flex gap-1.5 overflow-x-auto px-1 pb-1" role="tablist">
          {days.map((d, i) => (
            <button
              key={i}
              type="button"
              role="tab"
              aria-selected={open === i}
              onClick={() => setOpen(i)}
              className={cn(
                'min-h-9 shrink-0 rounded-full px-3.5 text-caption font-semibold',
                open === i
                  ? 'bg-accent-strong text-white dark:text-brand-900'
                  : 'bg-surface-2 text-ink-2',
              )}
            >
              {d.title || t('plansTab.dayN', { n: i + 1 })}
            </button>
          ))}
        </div>
      )}
      <ItemList items={days[open]?.items ?? []} />
    </Box>
  )
}

function ItemList({ items }: { items: string[] }) {
  const { t } = useTranslation()
  if (items.length === 0) return <p className="text-body text-ink-3">{t('card.restDay')}</p>
  return (
    <ol className="flex flex-col divide-y divide-border">
      {items.map((it, i) => (
        <li key={i} dir="auto" className="flex gap-3 py-2 text-body text-ink-2">
          <span className="w-5 shrink-0 text-ink-3 num">{i + 1}</span>
          {it}
        </li>
      ))}
    </ol>
  )
}

function Diet({ plan }: { plan: NonNullable<MemberCard['diet']> }) {
  const { t } = useTranslation()
  const meals = readBlocks(plan.meals).filter((m) => m.items.length > 0)
  const macros = (['calories', 'protein', 'carbs', 'fat'] as const).filter((k) => plan[k])
  return (
    <Box icon={Apple} title={t('card.dietTitle')}>
      <p dir="auto" className="mb-3 text-caption text-ink-3">
        {plan.name}
      </p>
      {macros.length > 0 && (
        <dl className="mb-3 grid grid-cols-4 gap-2">
          {macros.map((k) => (
            <div key={k} className="rounded-tile bg-surface-2 p-2 text-center">
              <dd className="text-title font-semibold text-ink num">{plan[k]}</dd>
              <dt className="text-[11px] text-ink-3">{t(`plansTab.macros.${k}`)}</dt>
            </div>
          ))}
        </dl>
      )}
      <div className="flex flex-col gap-3">
        {meals.map((m, i) => (
          <div key={i}>
            <p dir="auto" className="text-body font-semibold text-ink">
              {m.title}
            </p>
            <p dir="auto" className="text-body text-ink-2">
              {dotJoin(...m.items)}
            </p>
          </div>
        ))}
      </div>
    </Box>
  )
}

/** Tiny inline sparkline: keeps recharts out of the public card bundle. */
function Progress({ rows }: { rows: NonNullable<MemberCard['progress']> }) {
  const { t } = useTranslation()
  const weights = rows.filter((r) => r.weight_kg !== null).map((r) => Number(r.weight_kg))
  const first = weights[0]
  const last = weights.at(-1)
  const latest = rows.at(-1)
  const w = 280
  const h = 64
  const min = Math.min(...weights)
  const max = Math.max(...weights)
  const pts = weights
    .map((v, i) => {
      const x = weights.length === 1 ? w / 2 : (i / (weights.length - 1)) * w
      const y = max === min ? h / 2 : h - 6 - ((v - min) / (max - min)) * (h - 12)
      return `${x.toFixed(1)},${y.toFixed(1)}`
    })
    .join(' ')
  const change =
    first !== undefined && last !== undefined ? Math.round((last - first) * 10) / 10 : 0

  return (
    <Box icon={TrendingDown} title={t('card.progressTitle')}>
      <div className="flex items-end justify-between gap-3">
        <div>
          {last !== undefined && (
            <p className="font-brand text-display-lg font-bold text-ink num">
              {t('measure.kg', { value: last })}
            </p>
          )}
          {latest && (
            <p className="text-caption text-ink-3">
              {t('card.measuredOn', { date: formatDate(latest.measured_on, 'd MMM yyyy') })}
            </p>
          )}
        </div>
        {weights.length > 1 && change !== 0 && (
          <p className="text-body font-semibold text-ink-2 num" dir="ltr">
            {change > 0 ? '+' : ''}
            {change} kg
          </p>
        )}
      </div>
      {weights.length > 1 && (
        <svg
          viewBox={`0 0 ${w} ${h}`}
          className="mt-3 h-16 w-full"
          preserveAspectRatio="none"
          role="img"
          aria-label={t('measure.weightChart')}
        >
          <polyline
            points={pts}
            fill="none"
            stroke="var(--accent)"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
      )}
      {latest && (latest.body_fat !== null || latest.waist !== null) && (
        <p className="mt-2 text-caption text-ink-3 num">
          {dotJoin(
            latest.body_fat !== null && `${t('measure.fields.body_fat')} ${latest.body_fat}`,
            latest.waist !== null && `${t('measure.fields.waist')} ${latest.waist}`,
          )}
        </p>
      )}
    </Box>
  )
}
