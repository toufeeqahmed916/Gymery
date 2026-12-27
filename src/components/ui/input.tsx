import { Eye, EyeOff } from 'lucide-react'
import { useId, useState, type ComponentProps, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/cn'
import { stripTags } from '@/lib/format'

type FieldShellProps = {
  label: string
  /** Icon or small button shown at the end of the field */
  trailing?: ReactNode
  hint?: string
  error?: string
  className?: string
}

const wellClass =
  'flex h-12 items-center gap-2 rounded-control bg-surface-2 px-3.5 ring-1 ring-transparent transition-shadow focus-within:ring-brand-400'

function Message({ id, hint, error }: { id: string; hint?: string; error?: string }) {
  if (error) {
    return (
      <p id={id} className="text-caption text-danger">
        {error}
      </p>
    )
  }
  if (hint) {
    return (
      <p id={id} className="text-caption text-ink-3">
        {hint}
      </p>
    )
  }
  return null
}

/** Names and notes never keep code tags; passwords are left exactly as typed. */
function cleanTags(el: HTMLInputElement | HTMLTextAreaElement) {
  if (el.type === 'password' || el.type === 'file') return
  const clean = stripTags(el.value)
  if (clean !== el.value) el.value = clean
}

/** Labelled input on the soft `surface-2` well (ref 1 "Date / Payment / Note" fields). */
export function Field({
  label,
  trailing,
  hint,
  error,
  className,
  id,
  keepTags = false,
  onChange,
  ...props
}: FieldShellProps & ComponentProps<'input'> & { keepTags?: boolean }) {
  const autoId = useId()
  const inputId = id ?? autoId
  const msgId = `${inputId}-msg`
  return (
    <div className={cn('flex min-w-0 flex-col gap-1.5', className)}>
      <label htmlFor={inputId} className="text-caption text-ink-2">
        {label}
      </label>
      <div className={cn(wellClass, error && 'ring-danger')}>
        <input
          id={inputId}
          aria-invalid={error ? true : undefined}
          aria-describedby={error || hint ? msgId : undefined}
          className="h-full min-w-0 flex-1 bg-transparent text-body text-ink outline-none placeholder:text-ink-3"
          {...props}
          onChange={(e) => {
            if (!keepTags) cleanTags(e.target)
            return onChange?.(e)
          }}
        />
        {trailing && <span className="flex text-ink-3 [&_svg]:size-5">{trailing}</span>}
      </div>
      <Message id={msgId} hint={hint} error={error} />
    </div>
  )
}

/** Password field with a show/hide eye button. */
export function PasswordField(props: FieldShellProps & ComponentProps<'input'>) {
  const { t } = useTranslation()
  const [visible, setVisible] = useState(false)
  return (
    <Field
      {...props}
      keepTags // a visible password is type="text"
      type={visible ? 'text' : 'password'}
      trailing={
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? t('auth.hidePassword') : t('auth.showPassword')}
          aria-pressed={visible}
          className="-me-2 grid size-11 place-items-center rounded-full text-ink-3 hover:text-ink-2"
        >
          {visible ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
        </button>
      }
    />
  )
}

/** Native select on the same well (works well with Android pickers). */
export function SelectField({
  label,
  hint,
  error,
  className,
  id,
  children,
  ...props
}: Omit<FieldShellProps, 'trailing'> & ComponentProps<'select'>) {
  const autoId = useId()
  const inputId = id ?? autoId
  const msgId = `${inputId}-msg`
  return (
    <div className={cn('flex min-w-0 flex-col gap-1.5', className)}>
      <label htmlFor={inputId} className="text-caption text-ink-2">
        {label}
      </label>
      <div className={cn(wellClass, 'px-0', error && 'ring-danger')}>
        <select
          id={inputId}
          aria-invalid={error ? true : undefined}
          aria-describedby={error || hint ? msgId : undefined}
          className="h-full min-w-0 flex-1 cursor-pointer rounded-control bg-transparent px-3.5 text-body text-ink outline-none"
          {...props}
        >
          {children}
        </select>
      </div>
      <Message id={msgId} hint={hint} error={error} />
    </div>
  )
}

/** Multi-line note on the same well. */
export function TextAreaField({
  label,
  hint,
  error,
  className,
  id,
  onChange,
  ...props
}: Omit<FieldShellProps, 'trailing'> & ComponentProps<'textarea'>) {
  const autoId = useId()
  const inputId = id ?? autoId
  const msgId = `${inputId}-msg`
  return (
    <div className={cn('flex min-w-0 flex-col gap-1.5', className)}>
      <label htmlFor={inputId} className="text-caption text-ink-2">
        {label}
      </label>
      <textarea
        id={inputId}
        aria-invalid={error ? true : undefined}
        aria-describedby={error || hint ? msgId : undefined}
        rows={3}
        className={cn(
          'min-h-24 rounded-control bg-surface-2 px-3.5 py-3 text-body text-ink ring-1 ring-transparent outline-none placeholder:text-ink-3 focus:ring-brand-400',
          error && 'ring-danger',
        )}
        {...props}
        onChange={(e) => {
          cleanTags(e.target)
          return onChange?.(e)
        }}
      />
      <Message id={msgId} hint={hint} error={error} />
    </div>
  )
}
