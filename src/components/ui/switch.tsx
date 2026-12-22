import { cn } from '@/lib/cn'

/** On/off switch (role="switch"), 44px tap target. */
export function Switch({
  checked,
  onChange,
  label,
  disabled,
  className,
}: {
  checked: boolean
  onChange: (checked: boolean) => void
  /** Accessible name */
  label: string
  disabled?: boolean
  className?: string
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn('grid h-11 w-14 shrink-0 place-items-center disabled:opacity-50', className)}
    >
      <span
        className={cn(
          'flex h-7 w-12 items-center rounded-full p-0.5 transition-colors',
          checked ? 'bg-primary' : 'bg-surface-2 ring-1 ring-border',
        )}
      >
        <span
          className={cn(
            'size-6 rounded-full bg-white shadow-[0_1px_3px_rgba(29,16,32,0.25)] transition-transform',
            checked && 'translate-x-5 rtl:-translate-x-5',
          )}
        />
      </span>
    </button>
  )
}
