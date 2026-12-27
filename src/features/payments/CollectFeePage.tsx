import { toast } from 'sonner'
import { CalendarClock, RefreshCw, Search, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate, useSearchParams } from 'react-router'
import { MemberRow } from '@/components/shared/Rows'
import { AmountEntry } from '@/components/shared/AmountEntry'
import { ProofPicker } from '@/components/shared/ProofPicker'
import { TileGrid } from '@/components/shared/TileGrid'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Field } from '@/components/ui/input'
import { toRupees } from '@/features/app/fields'
import { METHOD_ICONS } from '@/features/app/methods'
import { useOwnerGym } from '@/features/app/owner'
import { FormError } from '@/features/auth/AuthShell'
import { useMembers, usePhotoUrls, type MemberListRow } from '@/features/members/api'
import { PlanPicker } from '@/features/members/components'
import { matchesSearch } from '@/features/members/lib'
import { METHODS } from '@/features/members/schemas'
import { usePlans } from '@/features/plans/api'
import { cn } from '@/lib/cn'
import { nextStart, planEnd } from '@/lib/cycle'
import { errorMessage } from '@/lib/errors'
import { formatDate, formatRs, todayPK } from '@/lib/format'
import type { PaymentMethod } from '@/types/database'
import { useCollectPayment, useLastEndDate, useMemberOpenInvoices, type PaymentResult } from './api'
import { ReceiptSheet } from './ReceiptSheet'

type Purpose = { kind: 'invoice'; id: string } | { kind: 'renew' } | { kind: 'other' }

/**
 * §7.2.6 Collect fee (AmountEntry pattern): member → what for (dues / renew /
 * other) → amount → method → date, note, screenshot → Save → receipt.
 * Opened with ?member=…&invoice=… from a profile, or empty from the "+" sheet.
 */
export default function CollectFeePage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const { gym, settings, readOnly } = useOwnerGym()
  const members = useMembers(gym.id)
  const plans = usePlans(gym.id)
  const collect = useCollectPayment(gym.id)

  const [memberId, setMemberId] = useState<string | null>(params.get('member'))
  const invoices = useMemberOpenInvoices(gym.id, memberId)
  // Choices left null fall back to defaults derived below (no syncing effects).
  const [purposeChoice, setPurpose] = useState<Purpose | null>(null)
  const [planChoice, setPlanId] = useState('')
  const [fresh, setFresh] = useState(false)
  const [discount, setDiscount] = useState('')
  const [discountReason, setDiscountReason] = useState('')
  const [typedAmount, setAmount] = useState<number | null>(null)
  const [method, setMethod] = useState<PaymentMethod>('cash')
  const [date, setDate] = useState(todayPK())
  const [note, setNote] = useState('')
  const [screenshot, setScreenshot] = useState<File | null>(null)
  const [paymentId, setPaymentId] = useState(() => crypto.randomUUID())
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [done, setDone] = useState<PaymentResult | null>(null)

  const member = members.data?.find((m) => m.id === memberId) ?? null
  const activePlans = useMemo(() => plans.data?.filter((p) => p.active) ?? [], [plans.data])
  const open = invoices.data ?? []
  // Default "what for": the invoice from the link, else the oldest dues, else a renewal.
  const preset = params.get('invoice')
  const firstDue = open.find((i) => i.id === preset) ?? open[0]
  const purpose: Purpose | null =
    purposeChoice ??
    (member && invoices.data
      ? firstDue
        ? { kind: 'invoice', id: firstDue.id }
        : { kind: 'renew' }
      : null)
  // Renewal: the member's current plan if it is still sold, else the first plan.
  const planId =
    planChoice ||
    (activePlans.find((p) => p.name === member?.plan_name) ?? activePlans[0])?.id ||
    ''
  const plan = activePlans.find((p) => p.id === planId)
  // Paying late keeps the fee date; "fresh" starts the plan on the payment day instead.
  const lastEndQuery = useLastEndDate(gym.id, memberId)
  const lastEnd = lastEndQuery.data === undefined ? (member?.end_date ?? null) : lastEndQuery.data
  const continued = plan ? nextStart(lastEnd, plan.duration_days, todayPK()) : null
  const canChoose = !!lastEnd && !!continued && lastEnd < date && continued < date
  const startFresh = canChoose && fresh
  const cameSince =
    canChoose &&
    member?.last_checkin_at &&
    formatDate(member.last_checkin_at, 'yyyy-MM-dd') > lastEnd
      ? member.last_checkin_at
      : null
  const period = (start: string) =>
    t('members.period', {
      from: formatDate(start, 'd MMM'),
      to: formatDate(planEnd(start, plan?.duration_days ?? 1)),
    })
  const invoice = purpose?.kind === 'invoice' ? open.find((i) => i.id === purpose.id) : undefined
  const discountRs = toRupees(discount)
  const renewTotal = plan ? Math.max(plan.price - discountRs, 0) : 0
  const max =
    purpose?.kind === 'invoice'
      ? (invoice?.balance ?? 0)
      : purpose?.kind === 'renew'
        ? renewTotal
        : null

  // The amount is prefilled with what is owed until the desk types its own.
  const amount = typedAmount ?? max ?? 0

  const pickPurpose = (p: Purpose) => {
    setPurpose(p)
    setAmount(null)
    setErrors({})
  }

  const subline = member
    ? purpose?.kind === 'invoice' && invoice
      ? t('payments.forInvoice', { what: invoice.description ?? '', name: member.full_name })
      : purpose?.kind === 'renew' && plan
        ? t('fee.forMember', { plan: plan.name, name: member.full_name })
        : member.full_name
    : t('payments.pickMemberFirst')

  const submit = () => {
    const e: Record<string, string> = {}
    if (!member) e.member = t('payments.errors.member')
    if (!purpose) e.purpose = t('payments.errors.purpose')
    if (purpose?.kind === 'renew' && !plan) e.purpose = t('payments.errors.plan')
    if (purpose?.kind === 'renew' && discountRs > 0 && !discountReason.trim())
      e.discountReason = t('members.form.reasonRequired')
    if (purpose?.kind === 'renew' && plan && discountRs > plan.price)
      e.discount = t('payments.errors.discountTooBig')
    if (amount <= 0) e.amount = t('payments.errors.amount')
    else if (max !== null && amount > max)
      e.amount = t('payments.errors.amountMax', { amount: formatRs(max, settings.digit_grouping) })
    if (purpose?.kind === 'other' && !note.trim()) e.note = t('payments.errors.noteForOther')
    if (date > todayPK()) e.date = t('payments.errors.futureDate')
    setErrors(e)
    if (Object.keys(e).length || !member || !purpose) {
      setFormError(Object.values(e)[0] ?? null)
      return
    }
    setFormError(null)
    collect.mutate(
      {
        id: paymentId,
        memberId: member.id,
        memberName: member.full_name,
        amount,
        method,
        invoiceId: purpose.kind === 'invoice' ? purpose.id : null,
        planId: purpose.kind === 'renew' ? planId : null,
        discount: purpose.kind === 'renew' ? discountRs : 0,
        discountReason: purpose.kind === 'renew' ? discountReason.trim() || null : null,
        startDate: purpose.kind === 'renew' && startFresh ? date : null,
        date,
        note,
        screenshot,
      },
      {
        onSuccess: (r) => {
          if (r.offline) {
            toast.success(t('offline.savedPayment'))
            reset()
            return
          }
          setDone(r)
          if (r.proofFailed) setFormError(t('payments.proofFailed'))
        },
        onError: (err) => setFormError(errorMessage(err)),
      },
    )
  }

  const reset = () => {
    setDone(null)
    setPaymentId(crypto.randomUUID())
    setMemberId(null)
    setPurpose(null)
    setPlanId('')
    setFresh(false)
    setDiscount('')
    setDiscountReason('')
    setAmount(null)
    setNote('')
    setScreenshot(null)
    setDate(todayPK())
    setFormError(null)
  }

  if (readOnly) {
    return (
      <Card className="text-body text-ink-2">
        <p>{t('app.readOnlyHint')}</p>
      </Card>
    )
  }

  return (
    <div className="-mx-5 -mt-5 lg:mx-auto lg:mt-0 lg:w-full lg:max-w-xl lg:overflow-hidden lg:rounded-hero lg:shadow-card">
      <AmountEntry
        title={t('fee.title')}
        amount={amount}
        onAmountChange={(v) => {
          setAmount(v)
          setErrors((e) => ({ ...e, amount: '' }))
        }}
        subline={subline}
        onBack={() => void navigate(-1)}
      >
        <section className="flex flex-col gap-2">
          <h2 className="text-caption font-semibold text-ink-2">{t('payments.member')}</h2>
          {member ? (
            <div className="flex items-center gap-2 rounded-tile bg-surface-2 px-3">
              <MemberRow
                name={member.full_name}
                subline={
                  member.dues > 0
                    ? t('payments.memberDues', {
                        amount: formatRs(member.dues, settings.digit_grouping),
                      })
                    : (member.plan_name ?? t('payments.noDues'))
                }
                className="min-w-0 flex-1"
              />
              {!params.get('member') && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setMemberId(null)
                    setPurpose(null)
                    setAmount(null)
                  }}
                >
                  <X size={14} aria-hidden="true" />
                  {t('payments.changeMember')}
                </Button>
              )}
            </div>
          ) : (
            <MemberPicker
              members={members.data ?? []}
              loading={members.isPending}
              error={errors.member}
              onPick={(id) => {
                setMemberId(id)
                setPurpose(null)
                setPlanId('')
                setFresh(false)
                setAmount(null)
                setErrors({})
              }}
            />
          )}
        </section>

        {member && (
          <section className="flex flex-col gap-2">
            <h2 className="text-caption font-semibold text-ink-2">{t('payments.whatFor')}</h2>
            <fieldset aria-label={t('payments.whatFor')} className="flex flex-col gap-2">
              {open.map((i) => (
                <PurposeOption
                  key={i.id}
                  selected={purpose?.kind === 'invoice' && purpose.id === i.id}
                  onClick={() => pickPurpose({ kind: 'invoice', id: i.id })}
                  title={i.description ?? t(`payments.invoiceTypes.${i.type}`)}
                  subtitle={t('payments.dueOn', { date: formatDate(i.due_date) })}
                  right={formatRs(i.balance, settings.digit_grouping)}
                />
              ))}
              <PurposeOption
                selected={purpose?.kind === 'renew'}
                onClick={() => pickPurpose({ kind: 'renew' })}
                title={t('payments.renew')}
                subtitle={t('payments.renewHint')}
                icon={<RefreshCw size={16} aria-hidden="true" />}
              />
              <PurposeOption
                selected={purpose?.kind === 'other'}
                onClick={() => pickPurpose({ kind: 'other' })}
                title={t('payments.other')}
                subtitle={t('payments.otherHint')}
              />
            </fieldset>
            {errors.purpose && <p className="text-caption text-danger">{errors.purpose}</p>}
          </section>
        )}

        {purpose?.kind === 'renew' && (
          <section className="flex flex-col gap-3">
            <PlanPicker
              plans={activePlans}
              value={planId}
              onChange={(id) => {
                setPlanId(id)
                setAmount(null)
              }}
            />
            {continued && !canChoose && (
              <p className="flex items-center gap-2 rounded-tile bg-surface-2 px-4 py-3 text-body text-ink-2">
                <CalendarClock size={16} className="shrink-0" aria-hidden="true" />
                {period(continued)}
              </p>
            )}
            {continued && canChoose && (
              <fieldset aria-label={t('payments.startFrom')} className="flex flex-col gap-2">
                <PurposeOption
                  selected={!fresh}
                  onClick={() => setFresh(false)}
                  title={t('payments.continueFrom', { date: formatDate(continued, 'd MMM') })}
                  subtitle={period(continued)}
                />
                <PurposeOption
                  selected={fresh}
                  onClick={() => setFresh(true)}
                  title={t('payments.startFresh', { date: formatDate(date, 'd MMM') })}
                  subtitle={period(date)}
                />
                <p className="text-caption text-ink-2">
                  {cameSince
                    ? t('payments.cameSince', { date: formatDate(cameSince, 'd MMM') })
                    : t('payments.notSeenSince')}
                </p>
              </fieldset>
            )}
            <div className="grid grid-cols-2 gap-3">
              <Field
                label={`${t('members.form.discount')} (${t('common.optional')})`}
                inputMode="numeric"
                trailing={<span className="text-caption">Rs</span>}
                value={discount}
                error={errors.discount}
                onChange={(e) => {
                  setDiscount(e.target.value.replace(/\D/g, '').slice(0, 9))
                  setAmount(null)
                }}
              />
              <Field
                label={t('members.form.discountReason')}
                value={discountReason}
                error={errors.discountReason}
                onChange={(e) => setDiscountReason(e.target.value)}
              />
            </div>
          </section>
        )}

        {member && purpose && (
          <>
            {errors.amount && <p className="text-caption text-danger">{errors.amount}</p>}
            {max !== null && amount > 0 && amount < max && (
              <p className="text-caption text-warning">
                {t('members.form.balanceAfter', {
                  amount: formatRs(max - amount, settings.digit_grouping),
                })}
              </p>
            )}

            <TileGrid
              label={t('fee.method')}
              value={method}
              onChange={setMethod}
              tiles={METHODS.map((m) => ({
                value: m,
                label: t(`fee.methods.${m}`),
                icon: METHOD_ICONS[m],
              }))}
            />

            <div className="grid grid-cols-2 gap-3">
              <Field
                label={t('fee.date')}
                type="date"
                max={todayPK()}
                value={date}
                error={errors.date}
                onChange={(e) => setDate(e.target.value)}
              />
              <ProofPicker file={screenshot} onChange={setScreenshot} />
            </div>
            <Field
              label={
                purpose.kind === 'other'
                  ? t('fee.note')
                  : `${t('fee.note')} (${t('common.optional')})`
              }
              placeholder={t('fee.notePlaceholder')}
              value={note}
              error={errors.note}
              maxLength={200}
              onChange={(e) => setNote(e.target.value)}
            />
          </>
        )}

        <FormError message={formError} />
        <Button
          size="lg"
          block
          disabled={collect.isPending || !member || !purpose}
          onClick={submit}
        >
          {t('fee.save', { amount: formatRs(amount, settings.digit_grouping) })}
        </Button>
      </AmountEntry>

      <ReceiptSheet result={done} title={t('payments.savedTitle')} onClose={() => navigate(-1)}>
        <div className="grid grid-cols-2 gap-2">
          <Button variant="secondary" size="md" onClick={reset}>
            {t('payments.collectAnother')}
          </Button>
          <Button
            variant="secondary"
            size="md"
            onClick={() => done && navigate(`/app/members/${done.member.id}`, { replace: true })}
          >
            {t('members.added.profile')}
          </Button>
        </div>
      </ReceiptSheet>
    </div>
  )
}

function PurposeOption({
  selected,
  onClick,
  title,
  subtitle,
  right,
  icon,
}: {
  selected: boolean
  onClick: () => void
  title: string
  subtitle: string
  right?: string
  icon?: React.ReactNode
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={cn(
        'flex min-h-14 w-full items-center gap-3 rounded-tile border-[1.5px] px-3 py-2 text-start transition-all active:scale-[0.99]',
        selected
          ? 'border-brand-900 bg-brand-50 dark:border-brand-400 dark:bg-primary-soft'
          : 'border-border bg-surface',
      )}
    >
      {icon && <span className="text-accent-strong">{icon}</span>}
      <span className="min-w-0 flex-1">
        <span dir="auto" className="block truncate text-body font-semibold text-ink">
          {title}
        </span>
        <span className="block truncate text-caption text-ink-3">{subtitle}</span>
      </span>
      {right && <span className="shrink-0 text-title text-ink num">{right}</span>}
    </button>
  )
}

/** Search by name, phone or member code; members who owe money come first. */
function MemberPicker({
  members,
  loading,
  error,
  onPick,
}: {
  members: MemberListRow[]
  loading: boolean
  error?: string
  onPick: (id: string) => void
}) {
  const { t } = useTranslation()
  const { gym, settings } = useOwnerGym()
  const [query, setQuery] = useState('')
  const list = useMemo(() => {
    const active = members.filter((m) => m.active && matchesSearch(m, query))
    return active.sort((a, b) => b.dues - a.dues).slice(0, 8)
  }, [members, query])
  const photos = usePhotoUrls(
    gym.id,
    list.map((m) => m.photo_url),
  )
  return (
    <div className="flex flex-col gap-1">
      <Field
        label={t('members.searchLabel')}
        className="[&>label]:sr-only"
        type="search"
        placeholder={t('members.searchPlaceholder')}
        value={query}
        error={error}
        onChange={(e) => setQuery(e.target.value)}
        trailing={<Search aria-hidden="true" />}
      />
      {loading && <p className="text-caption text-ink-3">{t('common.loading')}</p>}
      {!loading && list.length === 0 && (
        <p className="py-2 text-caption text-ink-3">{t('payments.noMatch')}</p>
      )}
      <ul>
        {list.map((m) => (
          <li key={m.id}>
            <MemberRow
              name={m.full_name}
              photoUrl={m.photo_url ? photos.data?.[m.photo_url] : null}
              subline={m.plan_name ?? m.member_code}
              onClick={() => onPick(m.id)}
              trailing={
                m.dues > 0 ? (
                  <span className="text-caption font-semibold text-warning num">
                    {formatRs(m.dues, settings.digit_grouping)}
                  </span>
                ) : undefined
              }
            />
          </li>
        ))}
      </ul>
    </div>
  )
}
