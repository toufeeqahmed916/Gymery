import { zodResolver } from '@hookform/resolvers/zod'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ChevronDown, UserPlus } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useForm, useWatch, type UseFormReturn } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { useNavigate, useSearchParams } from 'react-router'
import { toast } from 'sonner'
import { PageHeader } from '@/components/layout/PageHeader'
import { TileGrid } from '@/components/shared/TileGrid'
import { Button } from '@/components/ui/button'
import { Card, SectionHeader } from '@/components/ui/card'
import { Field, SelectField } from '@/components/ui/input'
import { toLocalPhone, toRupees } from '@/features/app/fields'
import { METHOD_ICONS } from '@/features/app/methods'
import { useOwnerGym } from '@/features/app/owner'
import { FormError } from '@/features/auth/AuthShell'
import { fetchLead, leadKeys, linkNewMember } from '@/features/leads/api'
import { usePlans } from '@/features/plans/api'
import { errorMessage } from '@/lib/errors'
import { formatRs, todayPK } from '@/lib/format'
import { useAddMember, useMembers, useTrainers, type AddMemberResult } from './api'
import { MemberBasics, MemberMoreDetails, PhotoPicker, PlanPicker } from './components'
import {
  METHODS,
  memberFieldsToRow,
  newMemberSchema,
  type MemberFieldsValues,
  type NewMemberValues,
} from './schemas'
import { usePhoneDuplicate } from './hooks'
import { WelcomeSheet } from './WelcomeSheet'

/** §7.2.5 Add member: details, plan, admission, discount, first payment. */
export default function AddMemberPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { gym, readOnly } = useOwnerGym()
  const plans = usePlans(gym.id)
  const trainers = useTrainers(gym.id)
  const addMember = useAddMember(gym.id)
  const phoneDup = usePhoneDuplicate(gym.id)
  const members = useMembers(gym.id)
  // "Convert to member" from Leads opens this page with ?lead=<id>
  const [params] = useSearchParams()
  const leadId = params.get('lead')
  const lead = useQuery({
    queryKey: [...leadKeys.all(gym.id), leadId],
    enabled: !!leadId,
    queryFn: () => fetchLead(leadId as string),
  })
  const [referredBy, setReferredBy] = useState('')
  const qc = useQueryClient()
  // one id per form: a double tap or retry never adds the member twice
  const [memberId, setMemberId] = useState(() => crypto.randomUUID())
  const [photo, setPhoto] = useState<File | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [done, setDone] = useState<(AddMemberResult & { name: string; phone: string }) | null>(null)

  const today = todayPK()
  const blank: NewMemberValues = {
    full_name: '',
    phone: '',
    gender: '',
    join_date: today,
    dob: '',
    cnic: '',
    emergency_contact: '',
    goal: '',
    health_notes: '',
    trainer_id: '',
    plan_id: '',
    start_date: today,
    admission_fee: '0',
    discount: '',
    discount_reason: '',
    payment_amount: '',
    payment_method: 'cash',
  }
  const form = useForm<NewMemberValues>({
    resolver: zodResolver(newMemberSchema),
    defaultValues: blank,
  })
  const err = (n: keyof NewMemberValues) => {
    const m = form.formState.errors[n]?.message
    return m ? t(m as never) : undefined
  }

  // prefill once from the lead (name, phone)
  const leadData = lead.data
  useEffect(() => {
    if (!leadData) return
    if (!form.getValues('full_name')) form.setValue('full_name', leadData.name)
    if (!form.getValues('phone')) form.setValue('phone', toLocalPhone(leadData.phone))
  }, [leadData, form])

  const activePlans = useMemo(() => plans.data?.filter((p) => p.active) ?? [], [plans.data])
  const [planId, admission, discount, payment, method, name] = useWatch({
    control: form.control,
    name: ['plan_id', 'admission_fee', 'discount', 'payment_amount', 'payment_method', 'full_name'],
  })
  const plan = activePlans.find((p) => p.id === planId)
  const total = plan ? plan.price - toRupees(discount) + toRupees(admission) : 0
  const paid = toRupees(payment)

  // Payment follows the total until the owner types their own amount.
  const syncPayment = (next: { plan?: typeof plan; admission?: string; discount?: string }) => {
    if (form.getFieldState('payment_amount').isDirty) return
    const p = 'plan' in next ? next.plan : plan
    const sum = p
      ? p.price -
        toRupees(next.discount ?? form.getValues('discount')) +
        toRupees(next.admission ?? form.getValues('admission_fee'))
      : 0
    form.setValue('payment_amount', sum > 0 ? String(sum) : '')
  }

  const pickPlan = (id: string) => {
    const p = activePlans.find((x) => x.id === id)
    form.setValue('plan_id', id)
    form.setValue('admission_fee', String(p?.admission_fee ?? 0))
    syncPayment({ plan: p, admission: String(p?.admission_fee ?? 0) })
  }

  // Two very fast taps can both get in before the button turns off.
  const saving = useRef(false)

  const onSubmit = async (v: NewMemberValues) => {
    if (saving.current) return
    setFormError(null)
    if (plan && toRupees(v.discount) > plan.price) {
      form.setError('discount', { message: 'members.form.discountTooHigh' })
      return
    }
    if (toRupees(v.payment_amount) > Math.max(total, 0)) {
      form.setError('payment_amount', { message: 'members.form.payTooHigh' })
      return
    }
    saving.current = true
    try {
      const result = await addMember.mutateAsync({
        id: memberId,
        member: {
          ...memberFieldsToRow(v),
          source: leadData?.source ?? (referredBy ? 'referral' : null),
        },
        photo,
        planId: v.plan_id || null,
        startDate: v.plan_id ? v.start_date || null : null,
        discount: v.plan_id ? toRupees(v.discount) : 0,
        discountReason: v.discount_reason || null,
        admissionFee: v.plan_id ? toRupees(v.admission_fee) : 0,
        paymentAmount: v.plan_id ? toRupees(v.payment_amount) : 0,
        paymentMethod: v.payment_method,
      })
      if (result.offline) {
        toast.success(t('offline.savedMember'))
        void navigate('/app/members')
        return
      }
      if (result.photoFailed) toast.warning(t('members.form.photoFailed'))
      try {
        await linkNewMember(result.member_id, referredBy || null, leadData?.id ?? null)
        if (leadData) void qc.invalidateQueries({ queryKey: leadKeys.all(gym.id) })
      } catch (linkErr) {
        console.warn('link member', linkErr)
        toast.warning(t('leads.linkFailed'))
      }
      setDone({ ...result, name: v.full_name, phone: v.phone })
    } catch (e) {
      console.error(e)
      setFormError(errorMessage(e))
    } finally {
      saving.current = false
    }
  }

  if (readOnly) {
    return (
      <>
        <PageHeader title={t('actions.addMember')} onBack={() => void navigate('/app/members')} />
        <FormError message={t('app.readOnlyHint')} />
      </>
    )
  }

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-5">
      <PageHeader title={t('actions.addMember')} onBack={() => void navigate('/app/members')} />

      <form
        onSubmit={(e) => void form.handleSubmit(onSubmit)(e)}
        noValidate
        className="flex flex-col gap-4"
      >
        <Card className="flex flex-col gap-4">
          <PhotoPicker name={name} file={photo} onChange={setPhoto} />
          <MemberBasics
            form={form as unknown as UseFormReturn<MemberFieldsValues>}
            dupes={phoneDup.dupes}
            onPhoneBlur={(p) => void phoneDup.check(p)}
          />
          {leadData && (
            <p className="rounded-tile bg-surface-2 px-4 py-3 text-caption text-ink-2">
              {t('leads.convertingFrom', { name: leadData.name })}
            </p>
          )}
          {members.data && members.data.length > 0 && (
            <SelectField
              label={t('members.form.referredBy')}
              value={referredBy}
              onChange={(e) => setReferredBy(e.target.value)}
            >
              <option value="">—</option>
              {members.data
                .filter((m) => m.active)
                .map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.full_name} · {m.member_code}
                  </option>
                ))}
            </SelectField>
          )}
        </Card>

        <Card className="flex flex-col gap-4">
          <SectionHeader title={t('members.form.membership')} />
          {plans.isPending ? (
            <p className="text-body text-ink-3">{t('common.loading')}</p>
          ) : (
            <PlanPicker plans={activePlans} value={planId} onChange={pickPlan} allowNone />
          )}
          {plan && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <Field
                  label={t('members.form.startDate')}
                  type="date"
                  error={err('start_date')}
                  {...form.register('start_date')}
                />
                <Field
                  label={t('plans.form.admission')}
                  inputMode="numeric"
                  trailing={<span className="text-caption">Rs</span>}
                  error={err('admission_fee')}
                  {...form.register('admission_fee', {
                    onChange: (e: { target: { value: string } }) =>
                      syncPayment({ admission: e.target.value }),
                  })}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Field
                  label={`${t('members.form.discount')} (${t('common.optional')})`}
                  inputMode="numeric"
                  trailing={<span className="text-caption">Rs</span>}
                  error={err('discount')}
                  {...form.register('discount', {
                    onChange: (e: { target: { value: string } }) =>
                      syncPayment({ discount: e.target.value }),
                  })}
                />
                <Field
                  label={t('members.form.discountReason')}
                  error={err('discount_reason')}
                  {...form.register('discount_reason')}
                />
              </div>
              <p className="flex items-center justify-between rounded-tile bg-surface-2 px-4 py-3 text-body text-ink-2">
                {t('members.form.total')}
                <span className="font-brand text-h2 font-bold text-ink num">
                  {formatRs(Math.max(total, 0))}
                </span>
              </p>
            </>
          )}
        </Card>

        {plan && total > 0 && (
          <Card className="flex flex-col gap-4">
            <SectionHeader title={t('members.form.firstPayment')} />
            <Field
              label={t('members.form.amountPaid')}
              inputMode="numeric"
              trailing={<span className="text-caption">Rs</span>}
              error={err('payment_amount')}
              hint={
                paid < total
                  ? t('members.form.balanceAfter', { amount: formatRs(total - paid) })
                  : undefined
              }
              {...form.register('payment_amount')}
            />
            {paid > 0 && (
              <TileGrid
                label={t('fee.method')}
                value={method}
                onChange={(m) => form.setValue('payment_method', m)}
                tiles={METHODS.map((m) => ({
                  value: m,
                  label: t(`fee.methods.${m}`),
                  icon: METHOD_ICONS[m],
                }))}
              />
            )}
          </Card>
        )}

        <Card className="p-0">
          <details className="group">
            <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between px-5 text-title text-ink">
              {t('members.form.moreDetails')}
              <ChevronDown
                size={20}
                aria-hidden="true"
                className="text-ink-3 transition-transform group-open:rotate-180"
              />
            </summary>
            <div className="px-5 pb-5">
              <MemberMoreDetails
                form={form as unknown as UseFormReturn<MemberFieldsValues>}
                trainers={trainers.data}
              />
            </div>
          </details>
        </Card>

        {formError && <FormError message={formError} />}
        <Button type="submit" size="lg" block disabled={form.formState.isSubmitting}>
          <UserPlus size={18} aria-hidden="true" />
          {paid > 0 && plan
            ? t('members.form.saveWithPayment', { amount: formatRs(paid) })
            : t('members.form.save')}
        </Button>
      </form>

      {done && (
        <WelcomeSheet
          gymId={gym.id}
          gymName={gym.name}
          member={{
            id: done.member_id,
            name: done.name,
            phone: done.phone,
            token: done.card_token,
          }}
          receipts={done.receipts ?? []}
          balance={done.balance ?? 0}
          onClose={() => navigate(`/app/members/${done.member_id}`, { replace: true })}
          onAddAnother={() => {
            form.reset(blank)
            setPhoto(null)
            setReferredBy('')
            setMemberId(crypto.randomUUID())
            setDone(null)
            window.scrollTo({ top: 0 })
          }}
        />
      )}
    </div>
  )
}
