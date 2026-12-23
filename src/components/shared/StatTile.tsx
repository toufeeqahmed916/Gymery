import { ArrowDownRight, ArrowUpRight, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'
import { IconChip } from './Avatar'

/** White stat card: icon chip, label, big number, delta or mini progress. */
export function StatTile({
  icon,
  iconColor,
  label,
  value,
  delta,
  progress,
  caption,
  className,
}: {
  icon: LucideIcon
  iconColor?: string
  label: string
  value: ReactNode
  delta?: { text: string; positive: boolean }
  /** 0–1, renders a thin bar */
  progress?: number
  caption?: string
  className?: string
}) {
  const long = typeof value === 'string' && value.length > 8
  return (
    <div className={cn('flex flex-col gap-3 rounded-card bg-surface p-4 shadow-card', className)}>
      <div className="flex items-center justify-between">
        <IconChip icon={icon} color={iconColor} size={36} />
        {delta && (
          <span
            className={cn(
              'inline-flex items-center gap-0.5 text-caption font-semibold num',
              delta.positive ? 'text-success' : 'text-danger',
            )}
          >
            {delta.positive ? (
              <ArrowUpRight size={14} aria-hidden="true" />
            ) : (
              <ArrowDownRight size={14} aria-hidden="true" />
            )}
            <bdi>{delta.text}</bdi>
          </span>
        )}
      </div>
      <div>
        <p className="text-caption text-ink-3">{label}</p>
        <p
          className={cn(
            'mt-0.5 font-brand font-bold whitespace-nowrap text-ink num',
            long ? 'text-h2' : 'text-h1',
          )}
        >
          {value}
        </p>
      </div>
      {progress !== undefined && (
        <div className="flex flex-col gap-1.5">
          <div className="h-1.5 overflow-hidden rounded-full bg-surface-2">
            <div
              className="h-full rounded-full"
              style={{
                width: `${Math.min(progress, 1) * 100}%`,
                backgroundColor: iconColor ?? 'var(--accent)',
              }}
            />
          </div>
          {caption && <p className="text-caption text-ink-3">{caption}</p>}
        </div>
      )}
    </div>
  )
}
