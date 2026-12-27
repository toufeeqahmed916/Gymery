import { Controller, useFormContext } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { Field } from '@/components/ui/input'
import { cn } from '@/lib/cn'
import { PAYMENT_METHODS, PERIODS, type DealValues } from './schemas'

/** A few choices, all visible at once; wraps on small phones. */
function Choices<T extends string>({
  label,
  value,
  onChange,
  options,
}: {
  label: string
  value: T
  onChange: (v: T) => void
  options: { value: T; label: string }[]
}) {
  return (
    <fieldset className="flex min-w-0 flex-col gap-1.5">
      <legend className="mb-1.5 text-caption text-ink-2">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => {
          const active = o.value === value
          return (
            <button
              key={o.value}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(o.value)}
              className={cn(
                'min-h-11 rounded-full px-4 text-body font-semibold transition-colors',
                active
                  ? 'bg-primary text-white shadow-[0_3px_0_var(--primary-edge)]'
                  : 'bg-surface-2 text-ink-2 hover:text-ink',
              )}
            >
              {o.label}
            </button>
          )
        })}
      </div>
    </fieldset>
  )
}

/** The founder's deal with this client: how long, how much, paid by (inside a FormProvider). */
export function DealFields() {
  const { t } = useTranslation()
  const {
    register,
    control,
    formState: { errors },
  } = useFormContext<DealValues>()
  const err = (key: keyof DealValues) => {
    const m = errors[key]?.message
    return m ? t(m as never) : undefined
  }

  return (
    <div className="flex flex-col gap-4">
      <Controller
        control={control}
        name="period"
        render={({ field }) => (
          <Choices
            label={t('admin.deal.period')}
            value={field.value}
            onChange={field.onChange}
            options={PERIODS.map((p) => ({ value: p, label: t(`admin.deal.periods.${p}`) }))}
          />
        )}
      />
      <Field
        label={t('admin.deal.amount')}
        hint={t('admin.deal.amountHint')}
        inputMode="numeric"
        dir="ltr"
        placeholder="5000"
        error={err('amount')}
        {...register('amount')}
      />
      <Controller
        control={control}
        name="method"
        render={({ field }) => (
          <Choices
            label={t('admin.deal.method')}
            value={field.value}
            onChange={field.onChange}
            options={PAYMENT_METHODS.map((m) => ({ value: m, label: t(`fee.methods.${m}`) }))}
          />
        )}
      />
      <Field label={t('admin.deal.note')} error={err('note')} {...register('note')} />
    </div>
  )
}
