import { useState } from 'react'
import { Controller, type UseFormReturn } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { SegmentedControl } from '@/components/shared/SegmentedControl'
import { Field } from '@/components/ui/input'
import { slugify, TIERS, type NewGymValues } from './schemas'

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="flex min-w-0 flex-col gap-4">
      <legend className="mb-4 text-micro text-ink-3 uppercase">{title}</legend>
      {children}
    </fieldset>
  )
}

/**
 * Gym + owner + subscription fields, shared by New gym and Edit gym.
 * In edit mode the owner email is shown read-only (it is the login).
 */
export function GymFields({
  form,
  mode,
  logo,
}: {
  form: UseFormReturn<NewGymValues>
  mode: 'create' | 'edit'
  logo?: React.ReactNode
}) {
  const { t } = useTranslation()
  const {
    register,
    control,
    setValue,
    formState: { errors },
  } = form
  const [slugTouched, setSlugTouched] = useState(mode === 'edit')
  const err = (key: keyof NewGymValues) => {
    const m = errors[key]?.message
    return m ? t(m as never) : undefined
  }

  const nameField = register('gym_name')

  return (
    <div className="flex flex-col gap-8">
      <Section title={t('admin.form.gymSection')}>
        {logo}
        <Field
          label={t('admin.form.gymName')}
          autoComplete="organization"
          error={err('gym_name')}
          {...nameField}
          onChange={(e) => {
            void nameField.onChange(e)
            if (!slugTouched) {
              setValue('slug', slugify(e.target.value), {
                shouldValidate: form.formState.isSubmitted,
              })
            }
          }}
        />
        <Field
          label={t('admin.form.slug')}
          hint={t('admin.form.slugHint')}
          dir="ltr"
          autoCapitalize="none"
          spellCheck={false}
          error={err('slug')}
          {...register('slug', {
            onChange: () => setSlugTouched(true),
          })}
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
      </Section>

      <Section title={t('admin.form.ownerSection')}>
        <Field
          label={t('admin.form.ownerName')}
          autoComplete="name"
          error={err('owner_name')}
          {...register('owner_name')}
        />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field
            label={t('admin.form.ownerEmail')}
            type="email"
            inputMode="email"
            autoComplete="email"
            dir="ltr"
            readOnly={mode === 'edit'}
            className={mode === 'edit' ? 'opacity-70' : undefined}
            error={err('owner_email')}
            {...register('owner_email')}
          />
          <Field
            label={t('admin.form.ownerPhone')}
            type="tel"
            inputMode="tel"
            dir="ltr"
            placeholder="03XXXXXXXXX"
            error={err('owner_phone')}
            {...register('owner_phone')}
          />
        </div>
      </Section>

      <Section title={t('admin.form.subscriptionSection')}>
        <div className="flex flex-col gap-1.5">
          <span className="text-caption text-ink-2">{t('admin.form.planTier')}</span>
          <Controller
            control={control}
            name="plan_tier"
            render={({ field }) => (
              <SegmentedControl
                label={t('admin.form.planTier')}
                value={field.value}
                onChange={field.onChange}
                options={TIERS.map((tier) => ({ value: tier, label: t(`admin.tiers.${tier}`) }))}
              />
            )}
          />
        </div>
        <Field
          label={t('admin.form.subscriptionEnd')}
          type="date"
          dir="ltr"
          error={err('subscription_end')}
          {...register('subscription_end')}
        />
      </Section>
    </div>
  )
}
