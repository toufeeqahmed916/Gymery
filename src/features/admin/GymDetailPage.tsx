import { zodResolver } from '@hookform/resolvers/zod'
import { KeyRound, Pause, Pencil, Phone, Play, ReceiptText, TriangleAlert } from 'lucide-react'
import { useState } from 'react'
import { FormProvider, useForm } from 'react-hook-form'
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
import { Field } from '@/components/ui/input'
import { feeLabel } from '@/features/app/fee'
import { toLocalPhone } from '@/features/app/fields'
import { isLifetime } from '@/features/auth/access'
import { FormError } from '@/features/auth/AuthShell'
import { errorMessage, functionErrorMessage } from '@/lib/errors'
import { dotJoin, daysLeft, formatDate, formatPhonePK } from '@/lib/format'
import type { AdminGymRow } from '@/types/database'
import {
  useAdminGyms,
  useChangeLogo,
  useGymPayments,
  useRecordPayment,
  useResetOwnerPassword,
  useSetGymStatus,
  useUpdateGym,
  type Credentials,
} from './api'
import { AdminStatusBadge, CredentialsSheet, LogoPicker } from './components'
import { adminGymStatus } from './status'
import { DealFields } from './DealFields'
import { GymFields } from './GymFields'
import {
  dealSchema,
  editGymSchema,
  monthsPeriod,
  type DealValues,
  type EditGymValues,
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
        subtitle={dotJoin(gym.city, gym.owner_name)}
        onBack={() => void navigate('/admin')}
        action={<AdminStatusBadge status={status} />}
      />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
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
    { label: t('admin.form.ownerEmail'), value: gym.owner_email },
    gym.owner_phone && {
      label: t('admin.form.ownerPhone'),
      value: formatPhonePK(gym.owner_phone),
    },
    gym.whatsapp_phone && {
      label: t('admin.form.gymPhone'),
      value: formatPhonePK(gym.whatsapp_phone),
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

      <dl className="grid grid-cols-1 gap-x-6 gap-y-3 rounded-tile bg-surface-2 p-4 sm:grid-cols-2">
        {facts.map((f) => (
          <div key={f.label} className="min-w-0">
            <dt className="text-caption text-ink-3">{f.label}</dt>
            <dd dir="auto" className="truncate text-body font-semibold text-ink">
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
  const update = useUpdateGym(gym)
  const [formError, setFormError] = useState<string | null>(null)
  const form = useForm<EditGymValues>({
    resolver: zodResolver(editGymSchema),
    defaultValues: {
      gym_name: gym.name,
      city: gym.city ?? '',
      address: gym.address ?? '',
      gym_phone: toLocalPhone(gym.whatsapp_phone),
      owner_name: gym.owner_name ?? '',
      owner_email: gym.owner_email,
      owner_phone: toLocalPhone(gym.owner_phone),
      subscription_end: gym.subscription_end,
    },
  })

  const onSubmit = async (values: EditGymValues) => {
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
      <FormProvider {...form}>
        <form
          noValidate
          onSubmit={(e) => void form.handleSubmit(onSubmit)(e)}
          className="flex flex-col gap-6"
        >
          <GymFields lockEmail />
          <Field
            label={t('admin.form.subscriptionEnd')}
            hint={t('admin.form.subscriptionEndHint')}
            type="date"
            dir="ltr"
            error={form.formState.errors.subscription_end && t('auth.rules.required')}
            {...form.register('subscription_end')}
          />
          <FormError message={formError} />
          <Button type="submit" size="lg" block disabled={update.isPending}>
            {t('common.save')}
          </Button>
        </form>
      </FormProvider>
    </Sheet>
  )
}

// ---------------------------------------------------------------- subscription

function SubscriptionCard({ gym, daysToEnd }: { gym: AdminGymRow; daysToEnd: number }) {
  const { t } = useTranslation()
  const record = useRecordPayment(gym.id)
  const [formError, setFormError] = useState<string | null>(null)
  const lifetime = isLifetime(gym.subscription_end)
  const fee = feeLabel(t, gym)

  const form = useForm<DealValues>({
    resolver: zodResolver(dealSchema),
    defaultValues: {
      period: monthsPeriod(gym.fee_months ?? 1),
      amount: gym.fee_amount ? String(gym.fee_amount) : '',
      method: 'jazzcash',
      note: '',
    },
  })

  const onSubmit = async (values: DealValues) => {
    setFormError(null)
    try {
      await record.mutateAsync(values)
      toast.success(t('admin.detail.recorded'))
      form.reset({ ...values, note: '' })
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
        action={fee && <span className="text-body font-semibold text-accent-strong">{fee}</span>}
      />
      <div className="flex items-baseline justify-between gap-3">
        <p className="font-display text-h1 text-ink num">
          {lifetime ? t('admin.deal.lifetime') : formatDate(gym.subscription_end)}
        </p>
        <p className={ended ? 'text-body font-semibold text-danger' : 'text-body text-ink-3'}>
          {lifetime
            ? t('admin.deal.lifetimeHint')
            : ended
              ? t('admin.endedOn', { date: formatDate(gym.subscription_end, 'd MMM') })
              : t('status.daysLeft', { count: daysToEnd })}
        </p>
      </div>

      {!lifetime && !gym.is_demo && (
        <FormProvider {...form}>
          <form
            noValidate
            onSubmit={(e) => void form.handleSubmit(onSubmit)(e)}
            className="flex flex-col gap-4 border-t pt-4"
          >
            <div>
              <p className="text-title text-ink">{t('admin.detail.recordPayment')}</p>
              <p className="text-caption text-ink-3">{t('admin.detail.recordHint')}</p>
            </div>
            <DealFields />
            <FormError message={formError} />
            <Button type="submit" size="lg" block disabled={record.isPending}>
              <ReceiptText size={18} aria-hidden="true" />
              {t('admin.detail.record')}
            </Button>
          </form>
        </FormProvider>
      )}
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
              subline={
                isLifetime(p.period_to)
                  ? dotJoin(formatDate(p.period_from), t('admin.deal.lifetime'), p.note)
                  : dotJoin(
                      t('admin.detail.period', {
                        from: formatDate(p.period_from, 'd MMM'),
                        to: formatDate(p.period_to, 'd MMM yyyy'),
                      }),
                      p.note,
                    )
              }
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
  const suspended = gym.status === 'suspended'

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
      <Button variant="secondary" size="lg" block onClick={() => setConfirm('reset')}>
        <KeyRound size={18} aria-hidden="true" />
        {t('admin.detail.resetPassword')}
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
