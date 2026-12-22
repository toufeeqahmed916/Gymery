import { startSupport } from '@/features/auth/session'
import { zodResolver } from '@hookform/resolvers/zod'
import { addDays, format, parseISO } from 'date-fns'
import {
  Download,
  Eye,
  KeyRound,
  Pause,
  Pencil,
  Phone,
  Play,
  ReceiptText,
  TriangleAlert,
} from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { useNavigate, useParams } from 'react-router'
import { toast } from 'sonner'
import { PageHeader } from '@/components/layout/PageHeader'
import { Avatar } from '@/components/shared/Avatar'
import { EmptyState, WhatsAppButton } from '@/components/shared/Misc'
import { TransactionRow } from '@/components/shared/Rows'
import { Button } from '@/components/ui/button'
import { Card, SectionHeader } from '@/components/ui/card'
import { ConfirmSheet, Sheet } from '@/components/ui/dialog'
import { Field, SelectField } from '@/components/ui/input'
import { FormError } from '@/features/auth/AuthShell'
import { errorMessage, functionErrorMessage } from '@/lib/errors'
import { daysLeft, formatDate, formatPhonePK, todayPK } from '@/lib/format'
import type { AdminGymRow } from '@/types/database'
import {
  exportGym,
  useAdminGyms,
  useChangeLogo,
  useGymPayments,
  useRecordSubscription,
  useResetOwnerPassword,
  useSetGymStatus,
  useUpdateGym,
  type Credentials,
} from './api'
import { AdminStatusBadge, CredentialsSheet, LogoPicker } from './components'
import { adminGymStatus } from './status'
import { GymFields } from './GymFields'
import {
  newGymSchema,
  PAYMENT_METHODS,
  subscriptionPaymentSchema,
  type NewGymValues,
  type SubscriptionPaymentValues,
} from './schemas'

export default function GymDetailPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { gymId = '' } = useParams()
  const gyms = useAdminGyms()
  const gym = gyms.data?.find((g) => g.id === gymId)

  if (gyms.isPending) return <p className="py-10 text-center text-ink-3">{t('common.loading')}</p>
  if (!gym) {
    return (
      <EmptyState
        icon={TriangleAlert}
        title={t('admin.detail.notFound')}
        action={
          <Button variant="secondary" onClick={() => void navigate('/admin')}>
            {t('common.back')}
          </Button>
        }
      />
    )
  }
  return <GymDetail key={gym.id} gym={gym} />
}

function GymDetail({ gym }: { gym: AdminGymRow }) {
  const navigate = useNavigate()
  const status = adminGymStatus(gym)
  const left = daysLeft(gym.subscription_end)

  return (
    <div className="mx-auto flex max-w-[1200px] flex-col gap-5">
      <PageHeader
        title={gym.name}
        subtitle={[gym.city, gym.slug].filter(Boolean).join(' · ')}
        onBack={() => void navigate('/admin')}
        action={<AdminStatusBadge status={status} />}
      />

      <div className="grid gap-5 lg:grid-cols-12">
        <div className="flex flex-col gap-5 lg:col-span-7">
          <OwnerCard gym={gym} />
          <SubscriptionCard gym={gym} daysToEnd={left} />
          <PaymentHistory gymId={gym.id} />
        </div>
        <div className="flex flex-col gap-5 lg:col-span-5">
          <ActionsCard gym={gym} />
        </div>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- owner

function OwnerCard({ gym }: { gym: AdminGymRow }) {
  const { t } = useTranslation()
  const changeLogo = useChangeLogo(gym.id)
  const [editing, setEditing] = useState(false)

  const facts = [
    { label: t('admin.form.ownerEmail'), value: gym.owner_email, ltr: true },
    gym.owner_phone && {
      label: t('admin.form.ownerPhone'),
      value: formatPhonePK(gym.owner_phone),
      ltr: true,
    },
    gym.whatsapp_phone && {
      label: t('admin.form.gymPhone'),
      value: formatPhonePK(gym.whatsapp_phone),
      ltr: true,
    },
    gym.address && { label: t('admin.form.address'), value: gym.address },
    { label: t('members.title'), value: t('admin.members', { count: gym.members_count }) },
    {
      label: t('admin.detail.createdLabel'),
      value: formatDate(gym.created_at),
    },
    {
      label: t('admin.detail.lastActiveLabel'),
      value: gym.last_active_at ? formatDate(gym.last_active_at) : t('admin.neverActive'),
    },
  ].filter(Boolean) as { label: string; value: string; ltr?: boolean }[]

  return (
    <Card className="flex flex-col gap-4">
      <div className="flex items-start gap-4">
        <Avatar name={gym.name} src={gym.logo_url} size={56} className="rounded-tile" />
        <div className="min-w-0 flex-1">
          <p className="text-caption text-ink-3">{t('admin.detail.owner')}</p>
          <p className="truncate text-title text-ink">{gym.owner_name ?? gym.owner_email}</p>
          <div className="mt-1 flex flex-col gap-0.5">
            {gym.owner_must_change_password && (
              <span className="inline-flex items-center gap-1 text-caption font-semibold text-warning">
                <KeyRound size={14} aria-hidden="true" />
                {t('admin.detail.mustChange')}
              </span>
            )}
            {!gym.setup_done && !gym.is_demo && (
              <span className="text-caption text-ink-3">{t('admin.detail.setupPending')}</span>
            )}
          </div>
        </div>
      </div>

      <dl className="grid gap-x-6 gap-y-3 rounded-tile bg-surface-2 p-4 sm:grid-cols-2">
        {facts.map((f) => (
          <div key={f.label} className="min-w-0">
            <dt className="text-caption text-ink-3">{f.label}</dt>
            <dd
              dir={f.ltr ? 'ltr' : undefined}
              className="truncate text-body font-semibold text-ink rtl:text-end"
            >
              {f.value}
            </dd>
          </div>
        ))}
      </dl>

      <div className="flex flex-wrap items-center gap-3">
        <Button variant="secondary" onClick={() => setEditing(true)}>
          <Pencil size={16} aria-hidden="true" />
          {t('admin.detail.edit')}
        </Button>
        {gym.owner_phone && (
          <>
            <a
              href={`tel:${gym.owner_phone}`}
              aria-label={t('common.call')}
              className="btn-3d btn-3d-secondary grid size-11 place-items-center rounded-full"
            >
              <Phone size={18} aria-hidden="true" />
            </a>
            <WhatsAppButton round phone={gym.owner_phone} text="" />
          </>
        )}
      </div>
      <div>
        <LogoPicker
          preview={false}
          name={gym.name}
          currentUrl={gym.logo_url}
          file={null}
          disabled={changeLogo.isPending}
          onChange={(file) => {
            if (!file) return
            changeLogo.mutate(file, {
              onSuccess: () => toast.success(t('admin.detail.saved')),
              onError: (err) => toast.error(errorMessage(err)),
            })
          }}
        />
      </div>

      {/* Mounted only while open, so the form always starts from the latest saved values */}
      {editing && <EditGymSheet gym={gym} onClose={() => setEditing(false)} />}
    </Card>
  )
}

function EditGymSheet({ gym, onClose }: { gym: AdminGymRow; onClose: () => void }) {
  const { t } = useTranslation()
  const update = useUpdateGym(gym.id)
  const [formError, setFormError] = useState<string | null>(null)
  const form = useForm<NewGymValues>({
    resolver: zodResolver(newGymSchema),
    defaultValues: {
      gym_name: gym.name,
      slug: gym.slug,
      city: gym.city ?? '',
      address: gym.address ?? '',
      gym_phone: gym.whatsapp_phone ? formatPhonePK(gym.whatsapp_phone).replace(' ', '') : '',
      owner_name: gym.owner_name ?? '',
      owner_email: gym.owner_email,
      owner_phone: gym.owner_phone ? formatPhonePK(gym.owner_phone).replace(' ', '') : '',
      plan_tier: gym.plan_tier,
      subscription_end: gym.subscription_end,
    },
  })

  const onSubmit = async (values: NewGymValues) => {
    setFormError(null)
    try {
      await update.mutateAsync(values)
      toast.success(t('admin.detail.saved'))
      onClose()
    } catch (err) {
      console.error(err)
      setFormError(errorMessage(err))
    }
  }

  return (
    <Sheet open onClose={onClose} title={t('admin.detail.edit')} className="sm:max-w-xl">
      <form
        noValidate
        onSubmit={(e) => void form.handleSubmit(onSubmit)(e)}
        className="flex flex-col gap-6"
      >
        <GymFields form={form} mode="edit" />
        <FormError message={formError} />
        <Button type="submit" size="lg" block disabled={update.isPending}>
          {t('common.save')}
        </Button>
      </form>
    </Sheet>
  )
}

// ---------------------------------------------------------------- subscription

function SubscriptionCard({ gym, daysToEnd }: { gym: AdminGymRow; daysToEnd: number }) {
  const { t } = useTranslation()
  const record = useRecordSubscription(gym.id)
  const [formError, setFormError] = useState<string | null>(null)

  // Next period starts the day after the current end (or today if it already ended).
  const from = daysToEnd >= 0 ? addDays(parseISO(gym.subscription_end), 1) : parseISO(todayPK())
  const defaults: SubscriptionPaymentValues = {
    amount: gym.last_payment_amount ? String(gym.last_payment_amount) : '',
    method: 'jazzcash',
    period_from: format(from, 'yyyy-MM-dd'),
    period_to: format(addDays(from, 29), 'yyyy-MM-dd'),
    note: '',
  }
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<SubscriptionPaymentValues>({
    resolver: zodResolver(subscriptionPaymentSchema),
    defaultValues: defaults,
  })
  const err = (key: keyof SubscriptionPaymentValues) => {
    const m = errors[key]?.message
    return m ? t(m as never) : undefined
  }

  const onSubmit = async (values: SubscriptionPaymentValues) => {
    setFormError(null)
    try {
      await record.mutateAsync(values)
      toast.success(t('admin.detail.recorded'))
      const nextFrom = addDays(parseISO(values.period_to), 1)
      reset({
        ...values,
        note: '',
        period_from: format(nextFrom, 'yyyy-MM-dd'),
        period_to: format(addDays(nextFrom, 29), 'yyyy-MM-dd'),
      })
    } catch (err) {
      console.error(err)
      setFormError(errorMessage(err))
    }
  }

  const ended = daysToEnd < 0
  return (
    <Card className="flex flex-col gap-4">
      <SectionHeader
        title={t('admin.detail.subscription')}
        action={
          <span className="rounded-full bg-primary-soft px-3 py-1 text-caption font-semibold text-accent-strong">
            {t(`admin.tiers.${gym.plan_tier}`)}
          </span>
        }
      />
      <div className="flex items-baseline justify-between gap-3">
        <p className="font-display text-h1 text-ink num">{formatDate(gym.subscription_end)}</p>
        <p className={ended ? 'text-body font-semibold text-danger' : 'text-body text-ink-3'}>
          {ended
            ? t('admin.endedOn', { date: formatDate(gym.subscription_end, 'd MMM') })
            : t('status.daysLeft', { count: daysToEnd })}
        </p>
      </div>

      <form
        noValidate
        onSubmit={(e) => void handleSubmit(onSubmit)(e)}
        className="flex flex-col gap-4 border-t pt-4"
      >
        <p className="text-title text-ink">{t('admin.detail.recordPayment')}</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label={t('admin.detail.amount')}
            inputMode="numeric"
            dir="ltr"
            error={err('amount')}
            {...register('amount')}
          />
          <SelectField label={t('admin.detail.method')} {...register('method')}>
            {PAYMENT_METHODS.map((m) => (
              <option key={m} value={m}>
                {t(`fee.methods.${m}`)}
              </option>
            ))}
          </SelectField>
          <Field
            label={t('admin.detail.periodFrom')}
            type="date"
            dir="ltr"
            error={err('period_from')}
            {...register('period_from')}
          />
          <Field
            label={t('admin.detail.periodTo')}
            type="date"
            dir="ltr"
            error={err('period_to')}
            {...register('period_to')}
          />
        </div>
        <Field label={t('admin.detail.note')} {...register('note')} />
        <FormError message={formError} />
        <Button type="submit" size="lg" block disabled={record.isPending}>
          <ReceiptText size={18} aria-hidden="true" />
          {t('admin.detail.record')}
        </Button>
      </form>
    </Card>
  )
}

function PaymentHistory({ gymId }: { gymId: string }) {
  const { t } = useTranslation()
  const payments = useGymPayments(gymId)
  return (
    <Card className="flex flex-col gap-2">
      <SectionHeader title={t('admin.detail.history')} />
      {payments.isPending && <p className="py-4 text-ink-3">{t('common.loading')}</p>}
      {payments.data?.length === 0 && (
        <p className="py-4 text-body text-ink-3">{t('admin.detail.noPayments')}</p>
      )}
      <ul className="flex flex-col divide-y">
        {payments.data?.map((p) => (
          <li key={p.id}>
            <TransactionRow
              title={t(`fee.methods.${p.method}`)}
              subline={t('admin.detail.period', {
                from: formatDate(p.period_from, 'd MMM'),
                to: formatDate(p.period_to, 'd MMM yyyy'),
              })}
              amount={p.amount}
              icon={ReceiptText}
            />
          </li>
        ))}
      </ul>
    </Card>
  )
}

// ---------------------------------------------------------------- actions

type Pending = 'suspend' | 'reactivate' | 'reset' | null

function ActionsCard({ gym }: { gym: AdminGymRow }) {
  const { t } = useTranslation()
  const setStatus = useSetGymStatus(gym.id)
  const resetPassword = useResetOwnerPassword(gym.id)
  const [confirm, setConfirm] = useState<Pending>(null)
  const [credentials, setCredentials] = useState<Credentials | null>(null)
  const [exporting, setExporting] = useState(false)
  const suspended = gym.status === 'suspended'
  const navigate = useNavigate()
  const [opening, setOpening] = useState(false)

  // Support mode (§7.3): view the gym as its owner, read-only, logged.
  const openSupport = async () => {
    setOpening(true)
    try {
      await startSupport(gym.id)
      await navigate('/app')
    } catch (err) {
      console.error(err)
      toast.error(errorMessage(err))
      setOpening(false)
    }
  }

  const runConfirm = async () => {
    try {
      if (confirm === 'reset') {
        const result = await resetPassword.mutateAsync()
        setCredentials({ ...result, gym_name: gym.name })
      } else if (confirm === 'suspend') {
        await setStatus.mutateAsync('suspended')
        toast.success(t('admin.detail.suspendedToast'))
      } else if (confirm === 'reactivate') {
        await setStatus.mutateAsync('active')
        toast.success(t('admin.detail.reactivatedToast'))
      }
    } catch (err) {
      console.error(err)
      toast.error(functionErrorMessage(err))
    } finally {
      setConfirm(null)
    }
  }

  const doExport = async () => {
    setExporting(true)
    try {
      await exportGym(gym.id, gym.slug)
      toast.success(t('admin.detail.exported'))
    } catch (err) {
      console.error(err)
      toast.error(errorMessage(err))
    } finally {
      setExporting(false)
    }
  }

  const copy = {
    suspend: {
      title: t('admin.detail.suspend'),
      body: t('admin.detail.suspendConfirm', { gym: gym.name }),
      danger: true,
    },
    reactivate: {
      title: t('admin.detail.reactivate'),
      body: t('admin.detail.reactivateConfirm', { gym: gym.name }),
      danger: false,
    },
    reset: {
      title: t('admin.detail.resetPassword'),
      body: t('admin.detail.resetConfirm', { email: gym.owner_email }),
      danger: false,
    },
  }

  return (
    <Card className="flex flex-col gap-3">
      <SectionHeader title={t('admin.detail.actions')} />
      <Button size="lg" block disabled={opening} onClick={() => void openSupport()}>
        <Eye size={18} aria-hidden="true" />
        {t('admin.detail.support')}
      </Button>
      <p className="-mt-1 text-caption text-ink-3">{t('admin.detail.supportHint')}</p>
      <Button variant="secondary" size="lg" block onClick={() => setConfirm('reset')}>
        <KeyRound size={18} aria-hidden="true" />
        {t('admin.detail.resetPassword')}
      </Button>
      <Button
        variant="secondary"
        size="lg"
        block
        disabled={exporting}
        onClick={() => void doExport()}
      >
        <Download size={18} aria-hidden="true" />
        {t('admin.detail.exportData')}
      </Button>
      {!gym.is_demo && (
        <Button
          variant="secondary"
          size="lg"
          block
          onClick={() => setConfirm(suspended ? 'reactivate' : 'suspend')}
          className={suspended ? undefined : 'text-danger'}
        >
          {suspended ? (
            <Play size={18} aria-hidden="true" />
          ) : (
            <Pause size={18} aria-hidden="true" />
          )}
          {suspended ? t('admin.detail.reactivate') : t('admin.detail.suspend')}
        </Button>
      )}

      <ConfirmSheet
        open={confirm !== null}
        title={confirm ? copy[confirm].title : ''}
        body={confirm ? copy[confirm].body : ''}
        confirmLabel={t('common.confirm')}
        danger={confirm ? copy[confirm].danger : false}
        pending={setStatus.isPending || resetPassword.isPending}
        onConfirm={() => void runConfirm()}
        onClose={() => setConfirm(null)}
      />
      <CredentialsSheet
        kind="reset"
        credentials={credentials}
        onClose={() => setCredentials(null)}
      />
    </Card>
  )
}
