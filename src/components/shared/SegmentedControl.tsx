import type { LucideIcon } from 'lucide-react'
import { cn } from '@/lib/cn'

export type SegmentOption<T extends string> = {
  value: T
  label: string
  icon?: LucideIcon
  count?: number
}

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
  const index = options.findIndex((o) => o.value === value)
  return (
    <fieldset
      aria-label={label}
      className={cn(
        'relative grid w-full min-w-0 auto-cols-fr grid-flow-col rounded-full bg-surface-2 p-1',
        className,
      )}
    >
      {index >= 0 && (
        <span
          aria-hidden="true"
          style={{
            width: `calc((100% - 0.5rem) / ${options.length})`,
            insetInlineStart: `calc(0.25rem + (100% - 0.5rem) * ${index / options.length})`,
          }}
          className="absolute inset-y-1 rounded-full bg-surface shadow-[0_1px_2px_rgba(29,16,32,0.06),0_4px_12px_rgba(29,16,32,0.08)] transition-[inset-inline-start] duration-200 ease-out dark:bg-primary dark:shadow-none"
        />
      )}
      {options.map((o) => {
        const active = o.value === value
        const Icon = o.icon
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(o.value)}
            className={cn(
              'relative inline-flex min-h-10 min-w-0 items-center justify-center gap-1.5 rounded-full text-body font-semibold transition-colors duration-200',
              // Four choices: no icons on a phone, so the words fit
              options.length > 3 ? 'px-1 text-caption sm:px-3 sm:text-body' : 'px-3',
              active ? 'text-ink dark:text-white' : 'text-ink-3 hover:text-ink-2',
            )}
          >
            {Icon && (
              <Icon
                size={17}
                aria-hidden="true"
                className={cn('shrink-0', options.length > 3 && 'hidden sm:block')}
              />
            )}
            {o.label}
            {!!o.count && <span className="text-caption num opacity-70">{o.count}</span>}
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
  options: Omit<SegmentOption<T>, 'icon'>[]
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
