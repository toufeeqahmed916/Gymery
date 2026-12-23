import { Camera, CircleSlash, Star } from 'lucide-react'
import { useEffect, useMemo, useRef } from 'react'
import type { UseFormReturn } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { Avatar } from '@/components/shared/Avatar'
import { Field, SelectField, TextAreaField } from '@/components/ui/input'
import type { Plan } from '@/features/plans/api'
import { useDurationLabel } from '@/features/plans/duration'
import { cn } from '@/lib/cn'
import { formatRs } from '@/lib/format'
import type { useTrainers } from './api'
import { GENDERS, type MemberFieldsValues } from './schemas'

/** Round photo with "Add photo" — compressed to ≤150 KB before upload. */
export function PhotoPicker({
  name,
  currentUrl,
  file,
  onChange,
}: {
  name: string
  currentUrl?: string | null
  file: File | null
  onChange: (file: File | null) => void
}) {
  const { t } = useTranslation()
  const input = useRef<HTMLInputElement>(null)
  const preview = useMemo(() => (file ? URL.createObjectURL(file) : null), [file])
  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview])

  return (
    <div className="flex items-center gap-4">
      <Avatar name={name || '?'} src={preview ?? currentUrl} size={72} />
      <div className="flex flex-col items-start gap-1">
        <button
          type="button"
          onClick={() => input.current?.click()}
          className="btn-3d btn-3d-secondary inline-flex h-11 items-center gap-2 rounded-control px-4 text-body font-semibold"
        >
          <Camera size={18} aria-hidden="true" />
          {preview || currentUrl ? t('members.form.changePhoto') : t('members.form.addPhoto')}
        </button>
        {file && (
          <button
            type="button"
            onClick={() => onChange(null)}
            className="min-h-9 text-caption font-semibold text-ink-3 hover:text-ink-2"
          >
            {t('members.form.removePhoto')}
          </button>
        )}
      </div>
      <input
        ref={input}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          onChange(e.target.files?.[0] ?? null)
          e.target.value = ''
        }}
      />
    </div>
  )
}

/** Plan tiles: name, duration, price; selected = plum border + soft fill (TileGrid look). */
export function PlanPicker({
  plans,
  value,
  onChange,
  allowNone,
}: {
  plans: Plan[]
  value: string
  onChange: (planId: string) => void
  allowNone?: boolean
}) {
  const { t } = useTranslation()
  const durationLabel = useDurationLabel()
  const tile = (selected: boolean) =>
    cn(
      'flex min-h-[84px] flex-col items-start justify-center gap-0.5 rounded-tile border-[1.5px] px-3 py-2.5 text-start transition-all active:scale-[0.98]',
      selected
        ? 'border-brand-900 bg-brand-50 shadow-[0_3px_0_var(--color-brand-200)] dark:border-brand-400 dark:bg-primary-soft dark:shadow-none'
        : 'border-border bg-surface',
    )
  return (
    <fieldset aria-label={t('members.form.plan')} className="grid grid-cols-2 gap-2.5">
      {plans.map((p) => (
        <button
          key={p.id}
          type="button"
          aria-pressed={value === p.id}
          onClick={() => onChange(p.id)}
          className={tile(value === p.id)}
        >
          <span dir="auto" className="w-full truncate text-body font-semibold text-ink">
            {p.name}
          </span>
          <span className="text-caption text-ink-3">
            {durationLabel(p.duration_days)}
            {p.tag && (
              <Star size={11} className="ms-1 inline text-accent-strong" aria-hidden="true" />
            )}
          </span>
          <span className="text-title text-ink num">{formatRs(p.price)}</span>
        </button>
      ))}
      {allowNone && (
        <button
          type="button"
          aria-pressed={value === ''}
          onClick={() => onChange('')}
          className={cn(tile(value === ''), 'items-center justify-center text-ink-2')}
        >
          <CircleSlash size={18} aria-hidden="true" />
          <span className="text-caption font-semibold">{t('members.form.noPlan')}</span>
        </button>
      )}
    </fieldset>
  )
}

type FieldsForm = UseFormReturn<MemberFieldsValues>

/** Name, phone, gender, join date — and the "More details" block. */
export function MemberBasics({
  form,
  dupes,
  onPhoneBlur,
}: {
  form: FieldsForm
  dupes: string[]
  onPhoneBlur: (phone: string) => void
}) {
  const { t } = useTranslation()
  const err = (n: keyof MemberFieldsValues) => {
    const m = form.formState.errors[n]?.message
    return m ? t(m as never) : undefined
  }
  const phone = form.register('phone')
  return (
    <>
      <Field
        label={t('members.form.name')}
        autoComplete="off"
        error={err('full_name')}
        {...form.register('full_name')}
      />
      <Field
        label={t('members.form.phone')}
        inputMode="tel"
        placeholder="03XXXXXXXXX"
        dir="ltr"
        error={err('phone')}
        hint={dupes.length ? t('members.form.samePhone', { names: dupes.join(', ') }) : undefined}
        {...phone}
        onBlur={(e) => {
          void phone.onBlur(e)
          onPhoneBlur(e.target.value)
        }}
      />
      <div className="grid grid-cols-2 gap-3">
        <SelectField label={t('members.form.gender')} {...form.register('gender')}>
          <option value="">—</option>
          {GENDERS.map((g) => (
            <option key={g} value={g}>
              {t(`members.genders.${g}`)}
            </option>
          ))}
        </SelectField>
        <Field
          label={t('members.form.joinDate')}
          type="date"
          error={err('join_date')}
          {...form.register('join_date')}
        />
      </div>
    </>
  )
}

export function MemberMoreDetails({
  form,
  trainers,
}: {
  form: FieldsForm
  trainers: ReturnType<typeof useTrainers>['data']
}) {
  const { t } = useTranslation()
  const err = (n: keyof MemberFieldsValues) => {
    const m = form.formState.errors[n]?.message
    return m ? t(m as never) : undefined
  }
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2">
        <Field
          label={t('members.form.dob')}
          type="date"
          error={err('dob')}
          {...form.register('dob')}
        />
        <Field
          label={t('members.form.cnic')}
          inputMode="numeric"
          dir="ltr"
          placeholder="35202-1234567-1"
          error={err('cnic')}
          {...form.register('cnic')}
        />
      </div>
      <Field label={t('members.form.emergency')} {...form.register('emergency_contact')} />
      <Field
        label={t('members.form.goal')}
        placeholder={t('members.form.goalPlaceholder')}
        {...form.register('goal')}
      />
      <TextAreaField
        label={t('members.form.health')}
        placeholder={t('members.form.healthPlaceholder')}
        rows={2}
        {...form.register('health_notes')}
      />
      {trainers && trainers.length > 0 && (
        <SelectField label={t('members.form.trainer')} {...form.register('trainer_id')}>
          <option value="">—</option>
          {trainers.map((tr) => (
            <option key={tr.id} value={tr.id}>
              {tr.name}
            </option>
          ))}
        </SelectField>
      )}
    </div>
  )
}
