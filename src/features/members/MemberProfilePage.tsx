import { differenceInCalendarDays, parseISO } from 'date-fns'
import {
  CalendarClock,
  Copy,
  Pencil,
  Phone,
  RefreshCw,
  Repeat,
  ScanLine,
  ShoppingBag,
  Snowflake,
  Trash2,
  UserCheck,
  UserX,
  Wallet,
  type LucideIcon,
  QrCode,
} from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate, useParams } from 'react-router'
import { toast } from 'sonner'
import { PageHeader } from '@/components/layout/PageHeader'
import { Avatar } from '@/components/shared/Avatar'
import { MembershipCard } from '@/components/shared/MembershipCard'
import { EmptyState, WhatsAppButton } from '@/components/shared/Misc'
import { TransactionRow } from '@/components/shared/Rows'
import { SegmentedControl } from '@/components/shared/SegmentedControl'
import { StatusBadge, type Status } from '@/components/shared/StatusBadge'
import { Button } from '@/components/ui/button'
import { Card, SectionHeader } from '@/components/ui/card'
import { ConfirmSheet } from '@/components/ui/dialog'
import { useOwnerGym } from '@/features/app/owner'
import { FormError } from '@/features/auth/AuthShell'
import { useCancelAddon, usePlans } from '@/features/plans/api'
import { SellAddonSheet } from '@/features/plans/SellAddonSheet'
import { cn } from '@/lib/cn'
import { errorMessage } from '@/lib/errors'
import {
  dotJoin,
  daysLeft,
  formatDate,
  formatPhonePK,
  formatRs,
  formatTime,
  todayPK,
} from '@/lib/format'
import {
  useMember,
  usePhotoUrls,
  useReferrals,
  useRegenerateCardToken,
  useSetMemberActive,
  useUnfreeze,
  type MemberDetail,
} from './api'
import { cardLink, memberBadge } from './lib'
import { PaymentDetailSheet } from '@/features/payments/PaymentDetailSheet'
import { ChangePlanSheet, FreezeSheet, RenewSheet } from './MemberSheets'
import { PayBySheet } from './PayBySheet'
import { PromiseLine } from './PromiseLine'
import { useFeeReminder, useWelcomeText } from './hooks'
import { MemberTraining } from '@/features/trainers/MemberTraining'

type Tab = 'payments' | 'attendance' | 'notes'
type SheetKind =
  'renew' | 'change' | 'freeze' | 'token' | 'active' | 'unfreeze' | 'addon' | 'payBy' | null

/** §7.2.4 Member profile. */
export default function MemberProfilePage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { memberId = '' } = useParams()
  const { gym } = useOwnerGym()
  const detail = useMember(gym.id, memberId)

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
      <PageHeader
        title={detail.data?.member.full_name ?? t('members.title')}
        onBack={() => void navigate('/app/members')}
      />
      {detail.isPending && <p className="text-body text-ink-3">{t('common.loading')}</p>}
      {detail.isLoadingError && <FormError message={errorMessage(detail.error)} />}
      {detail.data === null && <FormError message={t('members.notFound')} />}
      {detail.data && <Profile detail={detail.data} />}
    </div>
  )
}

function Profile({ detail }: { detail: MemberDetail }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { gym, readOnly } = useOwnerGym()
  const { member, status, memberships, freezes, openInvoices } = detail
  const plans = usePlans(gym.id)
  const photo = usePhotoUrls(gym.id, [member.photo_url])
  const welcome = useWelcomeText(gym.id, gym.name)
  const regenerate = useRegenerateCardToken(gym.id, member.id)
  const setActive = useSetMemberActive(gym.id, member.id)
  const unfreeze = useUnfreeze(gym.id, member.id)
  const [tab, setTab] = useState<Tab>('payments')
  const [sheet, setSheet] = useState<SheetKind>(null)
  const [removingAddon, setRemovingAddon] = useState<{ id: string; name: string } | null>(null)
  const cancelAddon = useCancelAddon(gym.id, member.id)
  const [receiptId, setReceiptId] = useState<string | null>(null)
  const openReceipt = (id: string) => setReceiptId(id)

  const today = todayPK()
  const current = memberships.find((m) => m.id === status?.membership_id) ?? null
  const upcoming = memberships.filter(
    (m) => m.status !== 'cancelled' && m.start_date > today && m.id !== current?.id,
  )
  const plan = plans.data?.find((p) => p.id === current?.plan_id)
  const currentFreezes = freezes.filter(
    (f) => f.membership_id === current?.id && f.to_date >= today,
  )
  // Same rules as rpc_change_plan: nothing paid on it and never frozen.
  const canChangePlan =
    !readOnly &&
    current !== null &&
    !detail.paidMembershipIds.includes(current.id) &&
    !freezes.some((f) => f.membership_id === current.id)
  const activePlans = plans.data?.filter((p) => p.active) ?? []
  const dues = status?.dues ?? 0
  const badge: Status = memberBadge({
    status: status?.status ?? member.status,
    active: member.active,
    days_left: status?.days_left ?? null,
  })
  const feeReminder = useFeeReminder()
  const fee = status && member.active ? feeReminder(status, current?.plan_id) : null
  const owed = fee?.owed ?? dues
  const link = cardLink(member.card_token)
  const promised = !!status?.pay_by && status.pay_by >= today && owed > 0
  // Trained after the plan ended: the renewal should continue from the old date
  const cameLate = fee?.late
    ? detail.checkins.filter((c) => !!status?.end_date && c.checkin_date > status.end_date).length
    : 0

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(link)
      toast.success(t('common.copied'))
    } catch {
      toast.error(t('errors.generic'))
    }
  }

  return (
    <>
      {/* header */}
      <Card className="flex flex-col gap-4">
        <div className="flex items-center gap-4">
          <Avatar
            name={member.full_name}
            src={member.photo_url ? photo.data?.[member.photo_url] : null}
            size={64}
          />
          <div className="min-w-0 flex-1">
            <p dir="auto" className="truncate font-display text-h2 text-ink">
              {member.full_name}
            </p>
            {member.phone && (
              <p className="text-body text-ink-2 num" dir="ltr">
                {formatPhonePK(member.phone)}
              </p>
            )}
            <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1">
              <StatusBadge
                status={badge}
                label={!member.active ? t('members.filters.archived') : undefined}
              />
              {member.active && member.is_inactive && <StatusBadge status="inactive" />}
              <span className="text-caption text-ink-3">
                {t('members.code')} <span className="font-semibold num">{member.member_code}</span>
              </span>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {member.phone && (
            <>
              <WhatsAppButton phone={member.phone} text="" className="flex-1" />
              <a
                href={`tel:${member.phone}`}
                className="btn-3d btn-3d-secondary inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-control px-4 text-body font-semibold"
              >
                <Phone size={18} aria-hidden="true" />
                {t('common.call')}
              </a>
            </>
          )}
          {!readOnly && (
            <Button
              variant="secondary"
              onClick={() => void navigate(`/app/members/${member.id}/edit`)}
              aria-label={t('members.editTitle')}
            >
              <Pencil size={16} aria-hidden="true" />
              {t('common.edit')}
            </Button>
          )}
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {/* membership */}
        {current ? (
          <div className="flex flex-col gap-3">
            <MembershipCard
              planName={plan?.name ?? status?.plan_name ?? ''}
              endDate={current.end_date}
              daysLeft={daysLeft(current.end_date)}
              totalDays={Math.max(
                differenceInCalendarDays(parseISO(current.end_date), parseISO(current.start_date)) +
                  1,
                1,
              )}
              status={member.active ? badge : ((status?.status ?? 'expired') as Status)}
              onRenew={readOnly || !member.active ? undefined : () => setSheet('renew')}
              onFreeze={
                readOnly || !member.active || current.end_date < today
                  ? undefined
                  : () => setSheet('freeze')
              }
            />
            {currentFreezes.map((f) => (
              <div
                key={f.id}
                className="flex items-center gap-3 rounded-tile bg-surface p-3 shadow-card"
              >
                <Snowflake size={18} className="shrink-0 text-info" aria-hidden="true" />
                <p className="flex-1 text-body text-ink-2">
                  {t('members.freeze.range', {
                    from: formatDate(f.from_date, 'd MMM'),
                    to: formatDate(f.to_date, 'd MMM'),
                  })}
                </p>
                {!readOnly && (
                  <Button variant="ghost" size="sm" onClick={() => setSheet('unfreeze')}>
                    {t('members.freeze.unfreeze')}
                  </Button>
                )}
              </div>
            ))}
            {upcoming.map((m) => (
              <p key={m.id} className="flex items-center gap-2 px-1 text-caption text-ink-2">
                <CalendarClock size={14} aria-hidden="true" />
                {t('members.upcoming', {
                  plan: plans.data?.find((p) => p.id === m.plan_id)?.name ?? '',
                  date: formatDate(m.start_date),
                })}
              </p>
            ))}
          </div>
        ) : (
          <Card>
            <EmptyState
              icon={CalendarClock}
              title={t('members.noPlan')}
              body={t('members.noPlanBody')}
              action={
                !readOnly && (
                  <Button onClick={() => setSheet('renew')}>{t('members.addPlan')}</Button>
                )
              }
            />
          </Card>
        )}

        {/* dues */}
        <Card className="flex flex-col gap-3">
          <SectionHeader title={t('members.duesTitle')} />
          <p
            className={cn(
              'font-brand text-display-lg font-bold num',
              owed > 0 ? 'text-ink' : 'text-ink-3',
            )}
          >
            {formatRs(owed)}
          </p>
          {fee?.late && (
            <StatusBadge
              status="unpaid"
              label={t('members.renewalLate', { count: -(status?.days_left ?? 0) })}
            />
          )}
          {status && <PromiseLine member={status} />}
          {cameLate > 0 && (
            <p className="text-caption text-ink-2">{t('members.cameLate', { count: cameLate })}</p>
          )}
          {openInvoices.length === 0 ? (
            !fee?.late && <StatusBadge status="paid" label={t('members.noDues')} />
          ) : (
            <ul className="flex flex-col divide-y divide-border">
              {openInvoices.map((i) => (
                <li key={i.id} className="flex items-center gap-3 py-2">
                  <div className="min-w-0 flex-1">
                    <p dir="auto" className="truncate text-body font-semibold text-ink">
                      {i.description ?? t(`members.invoiceTypes.${i.type}`)}
                    </p>
                    <p className="text-caption text-ink-3">
                      {t('members.dueOn', { date: formatDate(i.due_date) })}
                    </p>
                  </div>
                  <div className="text-end">
                    <p className="text-body font-semibold text-ink num">{formatRs(i.balance)}</p>
                    <StatusBadge status={i.status} />
                  </div>
                  {!readOnly && i.type === 'product' && i.balance === i.amount_due && (
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={t('addons.removeLabel', { name: i.description ?? '' })}
                      onClick={() => setRemovingAddon({ id: i.id, name: i.description ?? '' })}
                    >
                      <Trash2 size={15} aria-hidden="true" />
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
          {member.phone && fee && owed > 0 && (
            <WhatsAppButton
              block
              phone={member.phone}
              text={fee.text}
              label={t('members.remind')}
            />
          )}
          {!readOnly && member.active && (
            <Button
              variant={owed > 0 ? 'primary' : 'secondary'}
              onClick={() => void navigate(`/app/fee?member=${member.id}`)}
            >
              <Wallet size={16} aria-hidden="true" />
              {t('actions.collectFee')}
            </Button>
          )}
          {!readOnly && member.active && owed > 0 && (
            <Button variant="secondary" onClick={() => setSheet('payBy')}>
              <CalendarClock size={16} aria-hidden="true" />
              {t(promised ? 'members.payLater.change' : 'members.payLater.title')}
            </Button>
          )}
          {!readOnly && member.active && (
            <Button variant="secondary" onClick={() => setSheet('addon')}>
              <ShoppingBag size={16} aria-hidden="true" />
              {t('addons.sell')}
            </Button>
          )}
        </Card>
      </div>

      {/* actions */}
      <Card className="flex flex-col gap-1 px-3 py-2">
        {member.phone && (
          <div className="p-2">
            <WhatsAppButton
              block
              phone={member.phone}
              text={welcome(member.full_name, member.card_token)}
              label={t('members.sendCard')}
            />
          </div>
        )}
        <ActionRow icon={Copy} label={t('members.copyCard')} onClick={() => void copyLink()} />
        {member.active && (
          <ActionRow
            icon={QrCode}
            label={t('qr.card')}
            onClick={() => void navigate(`/app/qr-cards?member=${member.id}`)}
          />
        )}
        {canChangePlan && (
          <ActionRow
            icon={Repeat}
            label={t('members.changePlan')}
            onClick={() => setSheet('change')}
          />
        )}
        {!readOnly && (
          <ActionRow
            icon={RefreshCw}
            label={t('members.newCardLink')}
            onClick={() => setSheet('token')}
          />
        )}
        {!readOnly && (
          <ActionRow
            icon={member.active ? UserX : UserCheck}
            label={member.active ? t('members.deactivate') : t('members.reactivate')}
            danger={member.active}
            onClick={() => setSheet('active')}
          />
        )}
      </Card>

      <MemberTraining member={member} />

      {/* tabs */}
      <SegmentedControl
        label={t('members.tabsLabel')}
        value={tab}
        onChange={setTab}
        options={[
          { value: 'payments', label: t('members.tabs.payments') },
          { value: 'attendance', label: t('members.tabs.attendance') },
          { value: 'notes', label: t('members.tabs.notes') },
        ]}
      />
      <Card className="px-4 py-2">
        {tab === 'payments' &&
          (detail.payments.length === 0 ? (
            <p className="py-6 text-center text-body text-ink-3">{t('members.noPayments')}</p>
          ) : (
            <ul className="divide-y divide-border">
              {detail.payments.map((p) => (
                <li key={p.id} className={cn(p.voided && 'opacity-55')}>
                  <button
                    type="button"
                    onClick={() => void openReceipt(p.id)}
                    className="w-full rounded-tile text-start transition-colors hover:bg-surface-2/60"
                  >
                    <TransactionRow
                      icon={Wallet}
                      title={p.receipt_no}
                      subline={dotJoin(formatDate(p.paid_at), t(`fee.methods.${p.method}`))}
                      amount={p.amount}
                      meta={p.voided ? t('members.voided') : undefined}
                    />
                  </button>
                </li>
              ))}
            </ul>
          ))}
        {tab === 'attendance' &&
          (detail.checkins.length === 0 ? (
            <p className="py-6 text-center text-body text-ink-3">{t('members.noCheckins')}</p>
          ) : (
            <ul className="divide-y divide-border">
              {detail.checkins.map((c) => (
                <li key={c.id} className="flex items-center gap-3 py-3">
                  <ScanLine size={18} className="text-success" aria-hidden="true" />
                  <span className="flex-1 text-body text-ink">
                    {formatDate(c.checked_at, 'EEE, d MMM')}
                  </span>
                  <span className="text-caption text-ink-3 num">{formatTime(c.checked_at)}</span>
                </li>
              ))}
            </ul>
          ))}
        {tab === 'notes' && (
          <div className="flex flex-col gap-2 py-3">
            <p dir="auto" className="text-body whitespace-pre-wrap text-ink-2">
              {member.notes || t('members.noNotes')}
            </p>
            {member.health_notes && (
              <p dir="auto" className="text-body text-ink-2">
                <span className="font-semibold text-ink">{t('members.form.health')}: </span>
                {member.health_notes}
              </p>
            )}
            {member.goal && (
              <p dir="auto" className="text-body text-ink-2">
                <span className="font-semibold text-ink">{t('members.form.goal')}: </span>
                {member.goal}
              </p>
            )}
            <Referrals member={member} />
          </div>
        )}
      </Card>

      {/* sheets */}
      {sheet === 'payBy' && (
        <PayBySheet gymId={gym.id} member={member} onClose={() => setSheet(null)} />
      )}
      {sheet === 'addon' && <SellAddonSheet member={member} onClose={() => setSheet(null)} />}
      <ConfirmSheet
        open={!!removingAddon}
        title={t('addons.removeTitle')}
        body={t('addons.removeBody', { name: removingAddon?.name ?? '' })}
        confirmLabel={t('addons.remove')}
        danger
        pending={cancelAddon.isPending}
        onClose={() => setRemovingAddon(null)}
        onConfirm={() =>
          removingAddon &&
          cancelAddon.mutate(removingAddon.id, {
            onSuccess: () => {
              toast.success(t('addons.removed'))
              setRemovingAddon(null)
            },
            onError: (e) => toast.error(errorMessage(e)),
          })
        }
      />
      {sheet === 'renew' && (
        <RenewSheet
          gymId={gym.id}
          memberId={member.id}
          plans={activePlans}
          current={memberships.filter((m) => m.status !== 'cancelled')[0] ?? null}
          onClose={() => setSheet(null)}
        />
      )}
      <PaymentDetailSheet paymentId={receiptId} onClose={() => setReceiptId(null)} />
      {sheet === 'change' && current && (
        <ChangePlanSheet
          gymId={gym.id}
          memberId={member.id}
          plans={activePlans}
          membership={current}
          onClose={() => setSheet(null)}
        />
      )}
      {sheet === 'freeze' && current && (
        <FreezeSheet
          gymId={gym.id}
          memberId={member.id}
          membership={current}
          plan={plan}
          freezes={freezes}
          onClose={() => setSheet(null)}
        />
      )}
      <ConfirmSheet
        open={sheet === 'unfreeze'}
        title={t('members.freeze.unfreeze')}
        body={t('members.freeze.unfreezeBody')}
        confirmLabel={t('members.freeze.unfreeze')}
        pending={unfreeze.isPending}
        onClose={() => setSheet(null)}
        onConfirm={() => {
          const f = currentFreezes[0]
          if (!f) return
          unfreeze.mutate(f.id, {
            onSuccess: (r) =>
              toast.success(t('members.freeze.returned', { count: r.days_returned })),
            onError: (err) => toast.error(errorMessage(err)),
            onSettled: () => setSheet(null),
          })
        }}
      />
      <ConfirmSheet
        open={sheet === 'token'}
        title={t('members.newCardLink')}
        body={t('members.newCardLinkBody')}
        confirmLabel={t('members.newCardLinkConfirm')}
        danger
        pending={regenerate.isPending}
        onClose={() => setSheet(null)}
        onConfirm={() =>
          regenerate.mutate(undefined, {
            onSuccess: () => toast.success(t('members.newCardLinkDone')),
            onError: (err) => toast.error(errorMessage(err)),
            onSettled: () => setSheet(null),
          })
        }
      />
      <ConfirmSheet
        open={sheet === 'active'}
        title={member.active ? t('members.deactivate') : t('members.reactivate')}
        body={member.active ? t('members.deactivateBody') : t('members.reactivateBody')}
        confirmLabel={member.active ? t('members.deactivate') : t('members.reactivate')}
        danger={member.active}
        pending={setActive.isPending}
        onClose={() => setSheet(null)}
        onConfirm={() =>
          setActive.mutate(!member.active, {
            onSuccess: () => toast.success(t('members.saved')),
            onError: (err) => toast.error(errorMessage(err)),
            onSettled: () => setSheet(null),
          })
        }
      />
    </>
  )
}

function ActionRow({
  icon: Icon,
  label,
  onClick,
  danger,
}: {
  icon: LucideIcon
  label: string
  onClick: () => void
  danger?: boolean
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'flex min-h-12 items-center gap-3 rounded-tile px-2 text-start text-body font-semibold hover:bg-surface-2',
        danger ? 'text-danger' : 'text-ink',
      )}
    >
      <Icon size={18} aria-hidden="true" />
      {label}
    </button>
  )
}

function Referrals({ member }: { member: { id: string; referred_by: string | null } }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { gym, settings } = useOwnerGym()
  const refs = useReferrals(gym.id, member.id, member.referred_by)
  const by = refs.data?.by
  const brought = refs.data?.brought ?? []
  if (!by && brought.length === 0) return null
  const link = (m: { id: string; full_name: string }) => (
    <button
      key={m.id}
      type="button"
      onClick={() => void navigate(`/app/members/${m.id}`)}
      className="font-semibold text-accent-strong underline-offset-2 hover:underline"
    >
      {m.full_name}
    </button>
  )
  return (
    <div className="mt-1 flex flex-col gap-1.5 border-t border-border pt-3 text-body text-ink-2">
      {by && (
        <p dir="auto">
          <span className="font-semibold text-ink">{t('members.referredBy')}: </span>
          {link(by)}
        </p>
      )}
      {brought.length > 0 && (
        <p dir="auto">
          <span className="font-semibold text-ink">
            {t('members.referred', { count: brought.length })}:{' '}
          </span>
          {brought.map((m, i) => (
            <span key={m.id}>
              {i > 0 && ', '}
              {link(m)}
            </span>
          ))}
        </p>
      )}
      {brought.length > 0 && settings.referral_reward && (
        <p dir="auto" className="text-caption text-ink-3">
          {t('members.referralReward', { reward: settings.referral_reward })}
        </p>
      )}
    </div>
  )
}
