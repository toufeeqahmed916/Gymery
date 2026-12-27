import { CircleCheck, Inbox, MessageCircle, Pencil, Phone, Undo2 } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate, useSearchParams } from 'react-router'
import { toast } from 'sonner'
import { AmountDisplay } from '@/components/shared/AmountDisplay'
import { EmptyState } from '@/components/shared/Misc'
import { MemberRow } from '@/components/shared/Rows'
import { FilterChips } from '@/components/shared/SegmentedControl'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Sheet } from '@/components/ui/dialog'
import { FormError } from '@/features/auth/AuthShell'
import { errorMessage, functionErrorMessage } from '@/lib/errors'
import { dotJoin, formatDate, formatPhonePK, formatRs } from '@/lib/format'
import { openWhatsApp } from '@/lib/whatsapp'
import type { ClientRequestRow } from '@/types/database'
import { useApproveClient, useClientRequests, useSetRequestStatus, type Credentials } from './api'
import { CredentialsSheet } from './components'
import { monthsPeriod } from './schemas'

const STATUSES = ['pending', 'approved', 'rejected'] as const

/** Clients waiting for payment. Approve creates the gym, the login and the first payment. */
export function Requests() {
  const { t } = useTranslation()
  const requests = useClientRequests()
  const [params, setParams] = useSearchParams()
  const [created, setCreated] = useState<Credentials | null>(null)
  const status = STATUSES.find((s) => s === params.get('show')) ?? 'pending'
  const all = requests.data ?? []
  const list = all.filter((r) => r.status === status)
  const open = all.find((r) => r.id === params.get('open'))

  const go = (next: Record<string, string>) =>
    setParams({ tab: 'requests', ...next }, { replace: true })

  if (requests.isPending)
    return <p className="py-6 text-center text-ink-3">{t('common.loading')}</p>
  if (requests.isLoadingError) return <FormError message={errorMessage(requests.error)} />

  return (
    <section className="flex flex-col gap-3">
      <FilterChips
        label={t('admin.requests.label')}
        value={status}
        onChange={(show) => go({ show })}
        options={STATUSES.map((s) => ({
          value: s,
          label: t(`admin.requests.${s}`),
          count: all.filter((r) => r.status === s).length,
        }))}
      />
      {list.length === 0 ? (
        <Card>
          <EmptyState
            icon={status === 'pending' ? CircleCheck : Inbox}
            title={t('admin.todo.empty')}
            body={t(`admin.requests.emptyBody.${status}`)}
          />
        </Card>
      ) : (
        <ul className="grid gap-3 lg:grid-cols-2">
          {list.map((r) => (
            <li key={r.id} className="min-w-0 rounded-card bg-surface px-4 py-2 shadow-card">
              <MemberRow
                name={r.gym_name}
                subline={dotJoin(r.owner_name, r.city)}
                onClick={() => go({ show: status, open: r.id })}
                trailing={
                  <div className="flex flex-col items-end gap-0.5">
                    <span className="text-title text-ink num">{formatRs(r.fee_amount)}</span>
                    <span className="text-caption text-ink-3">
                      {t(`admin.deal.periods.${monthsPeriod(r.fee_months)}`)}
                    </span>
                  </div>
                }
              />
            </li>
          ))}
        </ul>
      )}

      {open && !created && (
        <RequestSheet
          key={open.id}
          request={open}
          onClose={() => go({ show: status })}
          onApproved={setCreated}
        />
      )}
      <CredentialsSheet
        kind="created"
        credentials={created}
        onClose={() => {
          setCreated(null)
          go({ show: 'approved' })
        }}
      />
    </section>
  )
}

function RequestSheet({
  request: r,
  onClose,
  onApproved,
}: {
  request: ClientRequestRow
  onClose: () => void
  onApproved: (c: Credentials) => void
}) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const approve = useApproveClient()
  const setStatus = useSetRequestStatus()
  const [error, setError] = useState<string | null>(null)
  const busy = approve.isPending || setStatus.isPending
  const period = t(`admin.deal.periods.${monthsPeriod(r.fee_months)}`)

  const onApprove = async () => {
    setError(null)
    try {
      onApproved(await approve.mutateAsync(r))
    } catch (err) {
      console.error(err)
      setError(functionErrorMessage(err))
    }
  }
  const move = async (status: 'pending' | 'rejected') => {
    setError(null)
    try {
      await setStatus.mutateAsync({ id: r.id, status })
      toast.success(
        t(status === 'rejected' ? 'admin.requests.movedOut' : 'admin.requests.movedBack'),
      )
      onClose()
    } catch (err) {
      console.error(err)
      setError(errorMessage(err))
    }
  }

  const facts = [
    [t('admin.form.ownerName'), r.owner_name],
    [t('admin.form.ownerPhone'), formatPhonePK(r.owner_phone)],
    [t('admin.form.ownerEmail'), r.owner_email],
    [t('admin.form.city'), r.city],
    [t('admin.form.address'), r.address],
    [t('admin.deal.period'), period],
    [t('admin.deal.method'), t(`fee.methods.${r.method}`)],
    [t('admin.deal.noteShort'), r.note],
    [t('admin.requests.added'), formatDate(r.created_at)],
    [
      t('admin.requests.decided'),
      r.status === 'approved' && r.decided_at ? formatDate(r.decided_at) : null,
    ],
  ].filter((f): f is [string, string] => !!f[1])

  return (
    <Sheet open onClose={onClose} title={r.gym_name} className="sm:max-w-xl">
      <div className="flex flex-col gap-3 rounded-hero bg-gradient-hero p-5 text-white shadow-hero">
        <div>
          <p className="text-micro text-white/75 uppercase">{period}</p>
          <AmountDisplay value={r.fee_amount} size="lg" className="mt-1 block" />
          <p dir="auto" className="mt-1 text-caption text-white/80">
            {dotJoin(r.owner_name, r.city)}
          </p>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Button variant="whatsapp" onClick={() => openWhatsApp(r.owner_phone, '')}>
            <MessageCircle size={18} aria-hidden="true" />
            {t('common.whatsapp')}
          </Button>
          <a
            href={`tel:${r.owner_phone}`}
            className="inline-flex h-11 items-center justify-center gap-2 rounded-control bg-white/15 text-body font-semibold hover:bg-white/25"
          >
            <Phone size={18} aria-hidden="true" />
            {t('common.call')}
          </a>
        </div>
      </div>

      <dl className="flex flex-col divide-y divide-border rounded-tile bg-surface-2 px-4">
        {facts.map(([label, value]) => (
          <div key={label} className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-3 py-2.5">
            <dt className="text-caption text-ink-3">{label}</dt>
            <dd className="text-body font-semibold break-words text-ink">
              <bdi>{value}</bdi>
            </dd>
          </div>
        ))}
      </dl>

      <FormError message={error} />
      {r.status === 'pending' && (
        <>
          <p className="text-caption text-ink-3">{t('admin.requests.approveHint')}</p>
          <div className="grid grid-cols-2 gap-3">
            <Button
              variant="secondary"
              size="lg"
              className="text-danger"
              disabled={busy}
              onClick={() => void move('rejected')}
            >
              {t('admin.requests.reject')}
            </Button>
            <Button size="lg" disabled={busy} onClick={() => void onApprove()}>
              {t(approve.isPending ? 'admin.requests.approving' : 'admin.requests.approve')}
            </Button>
          </div>
          <Button
            variant="ghost"
            disabled={busy}
            onClick={() => void navigate(`/admin/clients/${r.id}`)}
          >
            <Pencil size={16} aria-hidden="true" />
            {t('admin.detail.edit')}
          </Button>
        </>
      )}
      {r.status === 'rejected' && (
        <Button variant="secondary" size="lg" disabled={busy} onClick={() => void move('pending')}>
          <Undo2 size={18} aria-hidden="true" />
          {t('admin.requests.moveBack')}
        </Button>
      )}
      {r.status === 'approved' && r.created_gym_id && (
        <Button size="lg" onClick={() => void navigate(`/admin/gyms/${r.created_gym_id}`)}>
          {t('admin.created.openGym')}
        </Button>
      )}
    </Sheet>
  )
}
