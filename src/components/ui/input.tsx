import { useId, type InputHTMLAttributes, type ReactNode } from 'react'
import { cn } from '@/lib/cn'

type FieldProps = InputHTMLAttributes<HTMLInputElement> & {
  label: string
  /** Icon shown at the end of the field (calendar, card, pencil …) */
  trailing?: ReactNode
  error?: string
}

/** Labelled input on the soft `surface-2` well (ref 1 "Date / Payment / Note" fields). */
export function Field({ label, trailing, error, className, id, ...props }: FieldProps) {
  const autoId = useId()
  const inputId = id ?? autoId
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <label htmlFor={inputId} className="text-caption text-ink-2">
        {label}
      </label>
      <div
        className={cn(
          'flex h-12 items-center gap-2 rounded-control bg-surface-2 px-3.5 ring-1 ring-transparent transition-shadow focus-within:ring-brand-400',
          error && 'ring-danger',
        )}
      >
        <input
          id={inputId}
          aria-invalid={error ? true : undefined}
          className="h-full min-w-0 flex-1 bg-transparent text-body text-ink outline-none placeholder:text-ink-3"
          {...props}
        />
        {trailing && <span className="text-ink-3 [&_svg]:size-5">{trailing}</span>}
      </div>
      {error && <p className="text-caption text-danger">{error}</p>}
    </div>
  )
}
