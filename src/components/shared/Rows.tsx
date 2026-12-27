import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'
import { formatRs } from '@/lib/format'
import { Avatar, IconChip } from './Avatar'

/** Member list row: avatar, name, sub-line, trailing slot (StatusBadge / amount). */
export function MemberRow({
  name,
  photoUrl,
  subline,
  trailing,
  onClick,
  className,
}: {
  name: string
  photoUrl?: string | null
  subline: string
  trailing?: ReactNode
  onClick?: () => void
  className?: string
}) {
  const Comp = onClick ? 'button' : 'div'
  return (
    <Comp
      {...(onClick ? { type: 'button' as const, onClick } : {})}
      className={cn(
        'flex w-full items-center gap-3 py-2.5 text-start',
        onClick && 'rounded-tile transition-colors hover:bg-surface-2/60',
        className,
      )}
    >
      <Avatar name={name} src={photoUrl} />
      <div className="min-w-0 flex-1">
        <p dir="auto" className="truncate text-title text-ink">
          {name}
        </p>
        <p className="truncate text-caption text-ink-3">{subline}</p>
      </div>
      {trailing && <div className="shrink-0 text-end">{trailing}</div>}
    </Comp>
  )
}

/** Payment/transaction row with signed amount. Positive = money in. */
export function TransactionRow({
  title,
  subline,
  amount,
  icon,
  name,
  meta,
  className,
}: {
  title: string
  subline: string
  amount: number
  icon?: LucideIcon
  /** Used for the avatar when no icon is given */
  name?: string
  /** Small line under the amount (method, receipt no.) */
  meta?: string
  className?: string
}) {
  const positive = amount >= 0
  return (
    <div className={cn('flex items-center gap-3 py-2.5', className)}>
      {icon ? <IconChip icon={icon} /> : <Avatar name={name ?? title} />}
      <div className="min-w-0 flex-1">
        <p dir="auto" className="truncate text-title text-ink">
          {title}
        </p>
        <p className="truncate text-caption text-ink-3">{subline}</p>
      </div>
      <div className="shrink-0 text-end">
        <p className={cn('text-title num', positive ? 'text-ink' : 'text-danger')}>
          {positive ? '+' : '−'}
          {formatRs(Math.abs(amount))}
        </p>
        {meta && <p className="text-caption text-ink-3">{meta}</p>}
      </div>
    </div>
  )
}
