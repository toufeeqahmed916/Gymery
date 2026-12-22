import type { LucideIcon } from 'lucide-react'
import { cn } from '@/lib/cn'

export type Tile<T extends string> = { value: T; label: string; icon: LucideIcon }

/** 3-column selectable tiles (plan picker, payment method, expense type). */
export function TileGrid<T extends string>({
  tiles,
  value,
  onChange,
  label,
  className,
}: {
  tiles: Tile<T>[]
  value: T | null
  onChange: (value: T) => void
  label: string
  className?: string
}) {
  return (
    <fieldset aria-label={label} className={cn('grid min-w-0 grid-cols-3 gap-2.5', className)}>
      {tiles.map(({ value: v, label: l, icon: Icon }) => {
        const selected = v === value
        return (
          <button
            key={v}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange(v)}
            className={cn(
              'flex min-h-[84px] flex-col items-center justify-center gap-2 rounded-tile border-[1.5px] px-2 py-3 text-caption font-semibold transition-all duration-150 active:scale-[0.97]',
              selected
                ? 'border-brand-900 bg-brand-50 text-brand-900 shadow-[0_3px_0_var(--color-brand-200)] dark:border-brand-400 dark:bg-primary-soft dark:text-brand-100 dark:shadow-none'
                : 'border-border bg-surface text-ink-2',
            )}
          >
            <span
              className={cn(
                'grid size-9 place-items-center rounded-full transition-colors',
                selected
                  ? 'bg-brand-900 text-white dark:bg-brand-400 dark:text-brand-950'
                  : 'bg-surface-2 text-ink-2',
              )}
            >
              <Icon size={18} strokeWidth={2} aria-hidden="true" />
            </span>
            {l}
          </button>
        )
      })}
    </fieldset>
  )
}
