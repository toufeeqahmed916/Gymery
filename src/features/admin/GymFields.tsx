import type { ReactNode } from 'react'
import { useFormContext } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { Field } from '@/components/ui/input'
import type { GymFieldValues } from './schemas'

export function FormSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="flex min-w-0 flex-col gap-4">
      <legend className="mb-4 text-micro text-ink-3 uppercase">{title}</legend>
      {children}
    </fieldset>
  )
}

/** Gym + owner fields, shared by the client form and Edit gym (inside a FormProvider). */
export function GymFields({ lockEmail = false }: { lockEmail?: boolean }) {
  const { t } = useTranslation()
  const {
    register,
    formState: { errors },
  } = useFormContext<GymFieldValues>()
  const err = (key: keyof GymFieldValues) => {
    const m = errors[key]?.message
    return m ? t(m as never) : undefined
  }

  return (
    <>
      <FormSection title={t('admin.form.gymSection')}>
        <Field
          label={t('admin.form.gymName')}
          autoComplete="organization"
          error={err('gym_name')}
          {...register('gym_name')}
        />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label={t('admin.form.city')} error={err('city')} {...register('city')} />
          <Field
            label={t('admin.form.gymPhone')}
            hint={t('admin.form.gymPhoneHint')}
            type="tel"
            inputMode="tel"
            dir="ltr"
            placeholder="03XXXXXXXXX"
            error={err('gym_phone')}
            {...register('gym_phone')}
          />
        </div>
        <Field label={t('admin.form.address')} error={err('address')} {...register('address')} />
      </FormSection>

      <FormSection title={t('admin.form.ownerSection')}>
        <Field
          label={t('admin.form.ownerName')}
          autoComplete="name"
          error={err('owner_name')}
          {...register('owner_name')}
        />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field
            label={t('admin.form.ownerPhone')}
            type="tel"
            inputMode="tel"
            dir="ltr"
            placeholder="03XXXXXXXXX"
            error={err('owner_phone')}
            {...register('owner_phone')}
          />
          <Field
            label={t('admin.form.ownerEmail')}
            hint={lockEmail ? undefined : t('admin.form.ownerEmailHint')}
            type="email"
            inputMode="email"
            autoComplete="email"
            dir="ltr"
            readOnly={lockEmail}
            className={lockEmail ? 'opacity-70' : undefined}
            error={err('owner_email')}
            {...register('owner_email')}
          />
        </div>
      </FormSection>
    </>
  )
}
