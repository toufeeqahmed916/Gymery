import { Dumbbell, Snowflake } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/cn'
import { formatDate } from '@/lib/format'
import { ProgressRing } from './RingChart'
import { StatusBadge, type Status } from './StatusBadge'

/** Plan name, "Valid till 24 Jan", days-left ring, Renew / Freeze (ref 4 right). */
export function MembershipCard({
  planName,
  endDate,
  daysLeft,
  totalDays,
  status,
  onRenew,
  onFreeze,
  className,
}: {
  planName: string
  endDate: string
  daysLeft: number
  totalDays: number
  status: Status
  onRenew?: () => void
  onFreeze?: () => void
  className?: string
}) {
  const { t } = useTranslation()
  const ringColor =
    status === 'expired' || status === 'unpaid'
      ? 'var(--danger)'
      : status === 'expiring'
        ? 'var(--warning)'
        : 'var(--accent)'
  const late = status === 'unpaid'
  return (
    <div className={cn('rounded-card bg-surface p-5 shadow-card', className)}>
      <div className="flex items-center gap-4">
        <ProgressRing
          value={late ? 1 : Math.max(daysLeft, 0) / totalDays}
          size={84}
          stroke={7}
          color={ringColor}
        >
          <div className="text-center leading-none">
            <p className="font-brand text-h1 font-bold text-ink num">
              {late ? -daysLeft : Math.max(daysLeft, 0)}
            </p>
            <p className="mt-0.5 text-[10px] font-semibold text-ink-3 uppercase">
              {t(late ? 'membership.daysLateShort' : 'membership.daysLeftShort')}
            </p>
          </div>
        </ProgressRing>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 text-caption text-ink-3">
            <Dumbbell size={14} aria-hidden="true" />
            {t('membership.currentPlan')}
          </div>
          <p dir="auto" className="truncate text-title text-ink">
            {planName}
          </p>
          <p className="text-caption text-ink-2">
            {t(late ? 'membership.endedOn' : 'membership.validTill', {
              date: formatDate(endDate, 'd MMM yyyy'),
            })}
          </p>
          <StatusBadge status={status} className="mt-1" />
        </div>
      </div>
      {(onRenew || onFreeze) && (
        <div className="mt-4 flex gap-2.5">
          {onRenew && (
            <Button variant="primary" size="md" className="flex-1" onClick={onRenew}>
              {t('membership.renew')}
            </Button>
          )}
          {onFreeze && (
            <Button variant="secondary" size="md" onClick={onFreeze}>
              <Snowflake size={16} aria-hidden="true" />
              {t('membership.freeze')}
            </Button>
          )}
        </div>
      )}
    </div>
  )
}
