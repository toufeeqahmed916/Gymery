import { CalendarCheck, CircleAlert } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/cn'
import { formatDate, todayPK } from '@/lib/format'
import { payPromise } from './late'

/** "Will pay on 1 Jan", or "Promised 1 Jan, not paid" once the day has passed. */
export function PromiseLine({
  member,
  className,
}: {
  member: Parameters<typeof payPromise>[0]
  className?: string
}) {
  const { t } = useTranslation()
  const p = payPromise(member, todayPK())
  if (!p) return null
  const Icon = p.missed ? CircleAlert : CalendarCheck
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 text-caption font-semibold',
        p.missed ? 'text-danger' : 'text-ink-2',
        className,
      )}
    >
      <Icon size={14} strokeWidth={2.25} className="shrink-0" aria-hidden="true" />
      {t(p.missed ? 'members.payLater.missed' : 'members.payLater.promised', {
        date: formatDate(p.date, 'd MMM'),
      })}
    </span>
  )
}
