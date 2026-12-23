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

/** Title + subtitle + right amount + bar + "62% progress" (ref 3). PT packages, partial dues. */
export function ProgressRow({
  icon,
  title,
  subtitle,
  right,
  rightCaption,
  progress,
  caption,
  className,
}: {
  icon?: LucideIcon
  title: string
  subtitle: string
  right: string
  rightCaption?: string
  progress: number
  caption: string
  className?: string
}) {
  return (
    <div className={cn('rounded-card bg-surface p-4 shadow-card', className)}>
      <div className="flex items-start gap-3">
        {icon && <IconChip icon={icon} size={38} />}
        <div className="min-w-0 flex-1">
          <p dir="auto" className="truncate text-title text-ink">
            {title}
          </p>
          <p className="truncate text-caption text-ink-3">{subtitle}</p>
        </div>
        <div className="text-end">
          <p className="text-title text-ink num">{right}</p>
          {rightCaption && <p className="text-caption text-ink-3">{rightCaption}</p>}
        </div>
      </div>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-surface-2" dir="ltr">
        <div
          className="h-full rounded-full bg-gradient-to-r from-brand-600 to-brand-900 dark:from-brand-300 dark:to-brand-500"
          style={{ width: `${Math.min(progress, 1) * 100}%` }}
        />
      </div>
      <p className="mt-1.5 text-caption text-ink-3">{caption}</p>
    </div>
  )
}
