import { parseISO } from 'date-fns'
import { CalendarClock } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Sheet } from '@/components/ui/dialog'
import { Field } from '@/components/ui/input'
import { toRupees } from '@/features/app/fields'
import { FormError } from '@/features/auth/AuthShell'
import type { Plan } from '@/features/plans/api'
import { nextStart, planEnd, plusDays } from '@/lib/cycle'
import { errorMessage } from '@/lib/errors'
import { formatDate, formatRs, todayPK } from '@/lib/format'
import { useChangePlan, useFreeze, useRenew, type Freeze, type Membership } from './api'
import { PlanPicker } from './components'

function useDiscount() {
  const [discount, setDiscount] = useState('')
  const [reason, setReason] = useState('')
  const amount = toRupees(discount)
  const invalid = !/^\d{0,9}$/.test(discount.trim())
  return { discount, setDiscount, reason, setReason, amount, invalid }
}

/** Plan + optional discount; used by Renew and Change plan. */
function PlanForm({
  plans,
  planId,
  setPlanId,
  startDate,
  setStartDate,
  startHint,
  d,
}: {
  plans: Plan[]
  planId: string
  setPlanId: (id: string) => void
  startDate: string
  setStartDate: (v: string) => void
  startHint?: string
  d: ReturnType<typeof useDiscount>
}) {
  const { t } = useTranslation()
  const plan = plans.find((p) => p.id === planId)
  return (
    <>
      <PlanPicker plans={plans} value={planId} onChange={setPlanId} />
      <Field
        label={t('members.form.startDate')}
        type="date"
        hint={startHint}
        value={startDate}
        onChange={(e) => setStartDate(e.target.value)}
      />
      {plan && startDate && (
        <p className="flex items-center gap-2 rounded-tile bg-surface-2 px-4 py-3 text-body text-ink-2">
          <CalendarClock size={16} className="shrink-0" aria-hidden="true" />
          {t('members.period', {
            from: formatDate(startDate, 'd MMM'),
            to: formatDate(planEnd(startDate, plan.duration_days)),
          })}
        </p>
      )}
      <div className="grid grid-cols-2 gap-3">
        <Field
          label={`${t('members.form.discount')} (${t('common.optional')})`}
          inputMode="numeric"
          trailing={<span className="text-caption">Rs</span>}
          value={d.discount}
          error={d.invalid ? t('form.amountInvalid') : undefined}
          onChange={(e) => d.setDiscount(e.target.value)}
        />
        <Field
          label={t('members.form.discountReason')}
          value={d.reason}
          onChange={(e) => d.setReason(e.target.value)}
        />
      </div>
      {plan && (
        <p className="flex items-center justify-between rounded-tile bg-surface-2 px-4 py-3 text-body text-ink-2">
          {t('members.form.total')}
          <span className="font-brand text-h2 font-bold text-ink num">
            {formatRs(Math.max(plan.price - d.amount, 0))}
          </span>
        </p>
      )}
    </>
  )
}

function discountError(d: ReturnType<typeof useDiscount>, plan: Plan | undefined) {
  if (d.invalid) return 'form.amountInvalid'
  if (plan && d.amount > plan.price) return 'members.form.discountTooHigh'
  if (d.amount > 0 && !d.reason.trim()) return 'members.form.reasonRequired'
  if (!plan) return 'form.required'
  return null
}

/** Next membership (unpaid invoice). Continues from the old end date, also when late. */
export function RenewSheet({
  gymId,
  memberId,
  plans,
  current,
  onClose,
}: {
  gymId: string
  memberId: string
  plans: Plan[]
  current: Membership | null
  onClose: () => void
}) {
  const { t } = useTranslation()
  const renew = useRenew(gymId, memberId)
  const today = todayPK()
  const [planId, setPlanId] = useState(current?.plan_id ?? plans[0]?.id ?? '')
  const [typedStart, setStartDate] = useState<string | null>(null)
  const d = useDiscount()
  const [error, setError] = useState<string | null>(null)
  const plan = plans.find((p) => p.id === planId)
  const auto = nextStart(current?.end_date ?? null, plan?.duration_days ?? 30, today)
  const startDate = typedStart ?? auto

  const submit = () => {
    const e = discountError(d, plan)
    if (e || !plan) return setError(t((e ?? 'form.required') as never))
    setError(null)
    renew.mutate(
      {
        planId,
        startDate: startDate || null,
        discount: d.amount,
        discountReason: d.reason.trim() || null,
      },
      {
        onSuccess: (r) => {
          toast.success(
            t('members.renewed', {
              date: formatDate(r.end_date),
              amount: formatRs(Math.max(plan.price - d.amount, 0)),
            }),
          )
          onClose()
        },
        onError: (err) => setError(errorMessage(err)),
      },
    )
  }

  return (
    <Sheet open onClose={onClose} title={t('membership.renew')}>
      <PlanForm
        plans={plans}
        planId={planId}
        setPlanId={setPlanId}
        startDate={startDate}
        setStartDate={setStartDate}
        startHint={
          !current || auto === today
            ? undefined
            : current.end_date >= today
              ? t('members.renewHint', { date: formatDate(current.end_date) })
              : t('members.renewLateHint', { date: formatDate(current.end_date, 'd MMM') })
        }
        d={d}
      />
      <p className="text-caption text-ink-3">{t('members.renewFeeNote')}</p>
      {error && <FormError message={error} />}
      <Button size="lg" block disabled={renew.isPending} onClick={submit}>
        {t('membership.renew')}
      </Button>
    </Sheet>
  )
}

/** Fixes a desk mistake on a membership nobody has paid against yet. */
export function ChangePlanSheet({
  gymId,
  memberId,
  plans,
  membership,
  onClose,
}: {
  gymId: string
  memberId: string
  plans: Plan[]
  membership: Membership
  onClose: () => void
}) {
  const { t } = useTranslation()
  const change = useChangePlan(gymId, memberId)
  const [planId, setPlanId] = useState(membership.plan_id)
  const [startDate, setStartDate] = useState(membership.start_date)
  const d = useDiscount()
  const [error, setError] = useState<string | null>(null)
  const plan = plans.find((p) => p.id === planId)

  const submit = () => {
    const e = discountError(d, plan)
    if (e || !plan) return setError(t((e ?? 'form.required') as never))
    setError(null)
    change.mutate(
      {
        membershipId: membership.id,
        planId,
        startDate: startDate || null,
        discount: d.amount,
        discountReason: d.reason.trim() || null,
      },
      {
        onSuccess: () => {
          toast.success(t('members.planChanged'))
          onClose()
        },
        onError: (err) => setError(errorMessage(err)),
      },
    )
  }

  return (
    <Sheet open onClose={onClose} title={t('members.changePlan')}>
      <p className="text-body text-ink-2">{t('members.changePlanBody')}</p>
      <PlanForm
        plans={plans}
        planId={planId}
        setPlanId={setPlanId}
        startDate={startDate}
        setStartDate={setStartDate}
        d={d}
      />
      {error && <FormError message={error} />}
      <Button size="lg" block disabled={change.isPending} onClick={submit}>
        {t('common.save')}
      </Button>
    </Sheet>
  )
}

/** Freeze: frozen days are added to the end date right away (§8). */
export function FreezeSheet({
  gymId,
  memberId,
  membership,
  plan,
  freezes,
  onClose,
}: {
  gymId: string
  memberId: string
  membership: Membership
  plan: Plan | undefined
  freezes: Freeze[]
  onClose: () => void
}) {
  const { t } = useTranslation()
  const freeze = useFreeze(gymId, memberId)
  const today = todayPK()
  const start = membership.start_date > today ? membership.start_date : today
  const [from, setFrom] = useState(start)
  const [to, setTo] = useState(plusDays(start, 6))
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)

  const max = plan?.freeze_max_days ?? 0
  const used = freezes
    .filter((f) => f.membership_id === membership.id)
    .reduce(
      (n, f) =>
        n +
        Math.round((parseISO(f.to_date).getTime() - parseISO(f.from_date).getTime()) / 864e5) +
        1,
      0,
    )
  const days =
    from && to && to >= from
      ? Math.round((parseISO(to).getTime() - parseISO(from).getTime()) / 864e5) + 1
      : 0

  const submit = () => {
    if (!days) return setError(t('members.freeze.datesInvalid'))
    setError(null)
    freeze.mutate(
      { membershipId: membership.id, from, to, reason: reason.trim() },
      {
        onSuccess: () => {
          toast.success(
            t('members.freeze.done', {
              count: days,
              date: formatDate(plusDays(membership.end_date, days)),
            }),
          )
          onClose()
        },
        onError: (err) => setError(errorMessage(err)),
      },
    )
  }

  return (
    <Sheet open onClose={onClose} title={t('membership.freeze')}>
      <p className="text-body text-ink-2">
        {t('members.freeze.allowance', { max, used, left: Math.max(max - used, 0) })}
      </p>
      <div className="grid grid-cols-2 gap-3">
        <Field
          label={t('members.freeze.from')}
          type="date"
          value={from}
          onChange={(e) => {
            setFrom(e.target.value)
            setError(null)
          }}
        />
        <Field
          label={t('members.freeze.to')}
          type="date"
          value={to}
          onChange={(e) => {
            setTo(e.target.value)
            setError(null)
          }}
        />
      </div>
      <Field
        label={`${t('members.freeze.reason')} (${t('common.optional')})`}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
      />
      {days > 0 && (
        <p className="rounded-tile bg-surface-2 px-4 py-3 text-body text-ink-2">
          {t('members.freeze.preview', {
            count: days,
            date: formatDate(plusDays(membership.end_date, days)),
          })}
        </p>
      )}
      {error && <FormError message={error} />}
      <Button size="lg" block disabled={freeze.isPending || max === 0} onClick={submit}>
        {t('membership.freeze')}
      </Button>
    </Sheet>
  )
}
