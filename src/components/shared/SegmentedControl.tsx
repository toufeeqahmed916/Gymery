import { motion } from 'framer-motion'
import { useId } from 'react'
import { cn } from '@/lib/cn'

export type SegmentOption<T extends string> = { value: T; label: string }

/** Pill track with a sliding pill: white (light) / plum (dark). */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  label,
  className,
}: {
  options: SegmentOption<T>[]
  value: T
  onChange: (value: T) => void
  label: string
  className?: string
}) {
  const id = useId()
  return (
    <fieldset
      aria-label={label}
      className={cn('flex w-full min-w-0 rounded-full bg-surface-2 p-1', className)}
    >
      {options.map((o) => {
        const active = o.value === value
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(o.value)}
            className={cn(
              'relative min-h-10 flex-1 rounded-full px-3 text-body font-semibold transition-colors duration-200',
              active ? 'text-ink dark:text-white' : 'text-ink-3 hover:text-ink-2',
            )}
          >
            {active && (
              <motion.span
                layoutId={id}
                transition={{ type: 'spring', stiffness: 500, damping: 40 }}
                className="absolute inset-0 rounded-full bg-surface shadow-[0_1px_2px_rgba(29,16,32,0.06),0_4px_12px_rgba(29,16,32,0.08)] dark:bg-primary dark:shadow-none"
              />
            )}
            <span className="relative">{o.label}</span>
          </button>
        )
      })}
    </fieldset>
  )
}

/** Scrollable filter chips (Members: All · Active · Expiring …). Active = solid plum. */
export function FilterChips<T extends string>({
  options,
  value,
  onChange,
  label,
  className,
}: {
  options: (SegmentOption<T> & { count?: number })[]
  value: T
  onChange: (value: T) => void
  label: string
  className?: string
}) {
  return (
    <fieldset
      aria-label={label}
      className={cn(
        '-mx-5 flex min-w-0 [scrollbar-width:none] gap-2 overflow-x-auto px-5 pb-1',
        className,
      )}
    >
      {options.map((o) => {
        const active = o.value === value
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(o.value)}
            className={cn(
              'inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full px-4 text-body font-semibold transition-colors',
              active
                ? 'bg-primary text-white shadow-[0_3px_0_var(--primary-edge)]'
                : 'bg-surface text-ink-2 shadow-card',
            )}
          >
            {o.label}
            {o.count !== undefined && (
              <span className={cn('text-caption num', active ? 'text-white/70' : 'text-ink-3')}>
                {o.count}
              </span>
            )}
          </button>
        )
      })}
    </fieldset>
  )
}
