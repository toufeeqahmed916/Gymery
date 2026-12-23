import { zodResolver } from '@hookform/resolvers/zod'
import { Pencil, Plus, Snowflake, Star, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { ConfirmSheet, Sheet } from '@/components/ui/dialog'
import { Field, SelectField, TextAreaField } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { FormError } from '@/features/auth/AuthShell'
import { cn } from '@/lib/cn'
import { errorMessage } from '@/lib/errors'
import { dotJoin, formatRs } from '@/lib/format'
import { useDeletePlan, usePlans, useSavePlan, useSetPlanActive, type Plan } from './api'
import { useDurationLabel } from './duration'
import {
  DURATION_UNITS,
  planSchema,
  planToRow,
  splitDuration,
  type PlanFormValues,
} from './schemas'

/** Plan cards with edit / on-off / delete, plus "Add plan". Used by Plans and the setup wizard. */
export function PlanList({ gymId, readOnly }: { gymId: string; readOnly: boolean }) {
  const { t } = useTranslation()
  const plans = usePlans(gymId)
  const setActive = useSetPlanActive(gymId)
  const deletePlan = useDeletePlan(gymId)
  const durationLabel = useDurationLabel()
  const [editing, setEditing] = useState<Plan | 'new' | null>(null)
  const [deleting, setDeleting] = useState<Plan | null>(null)

  if (plans.isPending) return <p className="text-body text-ink-3">{t('common.loading')}</p>
  if (plans.isLoadingError) return <FormError message={errorMessage(plans.error)} />

  return (
    <div className="flex flex-col gap-3">
      <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {plans.data.map((p) => (
          <li
            key={p.id}
            className={cn(
              'flex min-w-0 flex-col gap-3 rounded-card p-4',
              p.active ? 'bg-surface shadow-card' : 'bg-surface-2',
            )}
          >
            <div className={'flex flex-col gap-3'}>
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <p dir="auto" className="truncate text-title text-ink">
                    {p.name}
                  </p>
                  <p className="text-caption text-ink-3">
                    {durationLabel(p.duration_days)}
                    {p.tag && (
                      <span className="ms-2 inline-flex items-center gap-1 font-semibold text-accent-strong">
                        <Star size={12} aria-hidden="true" />
                        {t(`plans.tags.${p.tag}`)}
                      </span>
                    )}
                  </p>
                </div>
                <p className="font-brand text-h2 font-bold text-ink num">{formatRs(p.price)}</p>
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-caption text-ink-2">
                <span>
                  {t('plans.admission')}: <span className="num">{formatRs(p.admission_fee)}</span>
                </span>
                <span className="inline-flex items-center gap-1">
                  <Snowflake size={12} aria-hidden="true" />
                  {p.freeze_max_days > 0
                    ? t('plans.freezeDays', { count: p.freeze_max_days })
                    : t('plans.noFreeze')}
                </span>
              </div>
              {p.perks.length > 0 && (
                <p dir="auto" className="text-caption text-ink-3">
                  {dotJoin(...p.perks)}
                </p>
              )}
            </div>
            {!readOnly && (
              <div className="flex items-center gap-1 border-t border-border pt-2">
                <Switch
                  checked={p.active}
                  label={t('plans.activeLabel', { name: p.name })}
                  disabled={setActive.isPending}
                  onChange={(active) =>
                    setActive.mutate(
                      { id: p.id, active },
                      { onError: (err) => toast.error(errorMessage(err)) },
                    )
                  }
                />
                <span className="text-caption text-ink-2">
                  {p.active ? t('plans.on') : t('plans.off')}
                </span>
                <div className="ms-auto flex gap-1">
                  <Button variant="ghost" size="sm" onClick={() => setEditing(p)}>
                    <Pencil size={14} aria-hidden="true" />
                    {t('common.edit')}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setDeleting(p)}
                    aria-label={t('plans.deleteLabel', { name: p.name })}
                  >
                    <Trash2 size={14} aria-hidden="true" />
                  </Button>
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>

      {!readOnly && (
        <Button variant="secondary" size="lg" block onClick={() => setEditing('new')}>
          <Plus size={18} aria-hidden="true" />
          {t('plans.add')}
        </Button>
      )}

      {editing && (
        <PlanSheet
          gymId={gymId}
          plan={editing === 'new' ? null : editing}
          nextSort={(plans.data.at(-1)?.sort ?? 0) + 1}
          onClose={() => setEditing(null)}
        />
      )}

      <ConfirmSheet
        open={deleting !== null}
        title={t('plans.deleteTitle')}
        body={t('plans.deleteBody', { name: deleting?.name ?? '' })}
        confirmLabel={t('plans.delete')}
        danger
        pending={deletePlan.isPending}
        onClose={() => setDeleting(null)}
        onConfirm={() => {
          if (!deleting) return
          deletePlan.mutate(deleting.id, {
            onSuccess: () => toast.success(t('plans.deleted')),
            onError: (err) => {
              const code = (err as { code?: string }).code
              toast.error(code === '23503' ? t('plans.inUse') : errorMessage(err))
            },
            onSettled: () => setDeleting(null),
          })
        }}
      />
    </div>
  )
}

function PlanSheet({
  gymId,
  plan,
  nextSort,
  onClose,
}: {
  gymId: string
  plan: Plan | null
  nextSort: number
  onClose: () => void
}) {
  const { t } = useTranslation()
  const save = useSavePlan(gymId)
  const [formError, setFormError] = useState<string | null>(null)
  const split = splitDuration(plan?.duration_days ?? 30)
  const form = useForm<PlanFormValues>({
    resolver: zodResolver(planSchema),
    defaultValues: {
      name: plan?.name ?? '',
      duration: String(split.value),
      unit: split.unit,
      price: plan ? String(plan.price) : '',
      admission_fee: plan ? String(plan.admission_fee) : '0',
      freeze_max_days: String(plan?.freeze_max_days ?? 0),
      tag: plan?.tag ?? 'none',
      perks: plan?.perks.join(', ') ?? '',
    },
  })
  const err = (name: keyof PlanFormValues) => {
    const m = form.formState.errors[name]?.message
    return m ? t(m as never) : undefined
  }

  const onSubmit = async (values: PlanFormValues) => {
    setFormError(null)
    try {
      await save.mutateAsync({
        id: plan?.id,
        values: { ...planToRow(values), ...(plan ? {} : { sort: nextSort }) },
      })
      toast.success(t('plans.saved'))
      onClose()
    } catch (e) {
      console.error(e)
      setFormError(errorMessage(e))
    }
  }

  return (
    <Sheet open onClose={onClose} title={plan ? t('plans.editTitle') : t('plans.addTitle')}>
      <form onSubmit={form.handleSubmit(onSubmit)} noValidate className="flex flex-col gap-4">
        <Field
          label={t('plans.form.name')}
          placeholder={t('plans.form.namePlaceholder')}
          error={err('name')}
          {...form.register('name')}
        />
        <div className="grid grid-cols-2 gap-3">
          <Field
            label={t('plans.form.duration')}
            inputMode="numeric"
            error={err('duration')}
            {...form.register('duration')}
          />
          <SelectField label={t('plans.form.unit')} {...form.register('unit')}>
            {DURATION_UNITS.map((u) => (
              <option key={u} value={u}>
                {t(`plans.units.${u}`)}
              </option>
            ))}
          </SelectField>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field
            label={t('plans.form.price')}
            inputMode="numeric"
            trailing={<span className="text-caption">Rs</span>}
            error={err('price')}
            {...form.register('price')}
          />
          <Field
            label={t('plans.form.admission')}
            inputMode="numeric"
            trailing={<span className="text-caption">Rs</span>}
            error={err('admission_fee')}
            {...form.register('admission_fee')}
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field
            label={t('plans.form.freeze')}
            inputMode="numeric"
            hint={t('plans.form.freezeHint')}
            error={err('freeze_max_days')}
            {...form.register('freeze_max_days')}
          />
          <SelectField label={t('plans.form.tag')} {...form.register('tag')}>
            <option value="none">{t('plans.tags.none')}</option>
            <option value="popular">{t('plans.tags.popular')}</option>
            <option value="best_value">{t('plans.tags.best_value')}</option>
          </SelectField>
        </div>
        <TextAreaField
          label={`${t('plans.form.perks')} (${t('common.optional')})`}
          placeholder={t('plans.form.perksPlaceholder')}
          rows={2}
          {...form.register('perks')}
        />
        {formError && <FormError message={formError} />}
        <Button type="submit" size="lg" block disabled={form.formState.isSubmitting}>
          {t('common.save')}
        </Button>
      </form>
    </Sheet>
  )
}
