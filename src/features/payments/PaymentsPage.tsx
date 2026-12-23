import { addMonths, format, parseISO } from 'date-fns'
import { ChevronLeft, ChevronRight, Download, Image as ImageIcon, Plus, Wallet } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { toast } from 'sonner'
import { PageHeader } from '@/components/layout/PageHeader'
import { AmountDisplay } from '@/components/shared/AmountDisplay'
import { Avatar } from '@/components/shared/Avatar'
import { CategoryBar } from '@/components/shared/CategoryBar'
import { EmptyState } from '@/components/shared/Misc'
import { SegmentedControl } from '@/components/shared/SegmentedControl'
import { StatusBadge, type Status } from '@/components/shared/StatusBadge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { METHOD_ICONS } from '@/features/app/methods'
import { useOwnerGym } from '@/features/app/owner'
import { FormError } from '@/features/auth/AuthShell'
import { useMembers } from '@/features/members/api'
import { METHODS } from '@/features/members/schemas'
import { cn } from '@/lib/cn'
import { errorMessage } from '@/lib/errors'
import { dotJoin, formatDate, formatRs, formatTime, todayPK } from '@/lib/format'
import { useInvoiceStatuses, useOpenInvoices, usePayments, type Invoice, type Payment } from './api'
import { exportPayments } from './export'
import { PaymentDetailSheet } from './PaymentDetailSheet'

type Tab = 'all' | 'paid' | 'partial' | 'pending'

/** Chart categorical palette (§6.2), one colour per method. */
const METHOD_COLORS = ['#35063E', '#B077BA', '#D4895A', '#5E9C83', '#C9A33A', '#6F86B8']

/** §7.2.7 Payments: month, totals by method, list grouped by day, void, export. */
export default function PaymentsPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { gym, settings, readOnly } = useOwnerGym()
  const grouping = settings.digit_grouping
  const [month, setMonth] = useState(() => todayPK().slice(0, 7))
  const [tab, setTab] = useState<Tab>('all')
  const [openId, setOpenId] = useState<string | null>(null)

  const payments = usePayments(gym.id, month)
  const members = useMembers(gym.id)
  const dues = useOpenInvoices(gym.id)
  const list = useMemo(() => payments.data ?? [], [payments.data])
  const statuses = useInvoiceStatuses(
    gym.id,
    list.flatMap((p) => (p.invoice_id ? [p.invoice_id] : [])),
  )
  const names = useMemo(
    () => new Map((members.data ?? []).map((m) => [m.id, m] as const)),
    [members.data],
  )

  const live = list.filter((p) => !p.voided)
  const total = live.reduce((s, p) => s + p.amount, 0)
  const byMethod = METHODS.map((m) => ({
    method: m,
    amount: live.filter((p) => p.method === m).reduce((s, p) => s + p.amount, 0),
  })).filter((x) => x.amount > 0)
  const biggest = Math.max(...byMethod.map((x) => x.amount), 1)

  const invoiceStatus = (p: Payment) =>
    p.invoice_id ? statuses.data?.[p.invoice_id]?.status : 'paid'
  const shown = list.filter((p) => {
    if (tab === 'all') return true
    if (p.voided) return false
    const s = invoiceStatus(p)
    return tab === 'paid' ? s === 'paid' : s === 'partial' || s === 'overdue' || s === 'pending'
  })
  const days = groupByDay(shown)

  const current = todayPK().slice(0, 7)
  const shift = (n: number) => setMonth(format(addMonths(parseISO(`${month}-01`), n), 'yyyy-MM'))

  const doExport = async () => {
    try {
      await exportPayments({
        payments: list,
        month,
        names,
        invoices: statuses.data ?? {},
        t,
      })
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={t('payments.title')}
        subtitle={t('payments.subtitle')}
        onBack={() => void navigate(-1)}
        action={
          !readOnly && (
            <Button
              size="icon"
              onClick={() => void navigate('/app/fee')}
              aria-label={t('fee.title')}
            >
              <Plus size={22} aria-hidden="true" />
            </Button>
          )
        }
      />

      <Card className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-2">
          <Button
            variant="secondary"
            size="icon"
            onClick={() => shift(-1)}
            aria-label={t('payments.prevMonth')}
          >
            <ChevronLeft size={18} aria-hidden="true" className="rtl:rotate-180" />
          </Button>
          <p className="font-display text-title text-ink">
            {formatDate(`${month}-01`, 'MMMM yyyy')}
          </p>
          <Button
            variant="secondary"
            size="icon"
            disabled={month >= current}
            onClick={() => shift(1)}
            aria-label={t('payments.nextMonth')}
          >
            <ChevronRight size={18} aria-hidden="true" className="rtl:rotate-180" />
          </Button>
        </div>
        <div>
          <p className="text-caption text-ink-3">{t('payments.collected')}</p>
          <AmountDisplay value={total} size="lg" grouping={grouping} />
          <p className="text-caption text-ink-3">
            {t('payments.count', { count: live.length })}
            {dues.data && dues.data.length > 0 && (
              <>
                {' · '}
                {t('payments.duesTotal', {
                  amount: formatRs(
                    dues.data.reduce((s, i) => s + i.balance, 0),
                    grouping,
                  ),
                })}
              </>
            )}
          </p>
        </div>
        {byMethod.length > 0 && (
          <div className="flex flex-col gap-3">
            {byMethod.map((x) => (
              <CategoryBar
                key={x.method}
                icon={METHOD_ICONS[x.method]}
                color={METHOD_COLORS[METHODS.indexOf(x.method)] ?? '#35063E'}
                label={t(`fee.methods.${x.method}`)}
                amount={x.amount}
                share={x.amount / biggest}
              />
            ))}
          </div>
        )}
        <Button
          variant="secondary"
          size="md"
          disabled={list.length === 0}
          onClick={() => void doExport()}
        >
          <Download size={16} aria-hidden="true" />
          {t('payments.export')}
        </Button>
      </Card>

      <SegmentedControl
        label={t('payments.filter')}
        value={tab}
        onChange={setTab}
        options={[
          { value: 'all', label: t('payments.tabs.all') },
          { value: 'paid', label: t('payments.tabs.paid') },
          { value: 'partial', label: t('payments.tabs.partial') },
          { value: 'pending', label: t('payments.tabs.pending') },
        ]}
      />

      {payments.isLoadingError && <FormError message={errorMessage(payments.error)} />}

      {tab === 'pending' ? (
        <PendingList
          invoices={dues.data ?? []}
          loading={dues.isPending}
          names={names}
          onCollect={(memberId, invoiceId) =>
            void navigate(`/app/fee?member=${memberId}&invoice=${invoiceId}`)
          }
        />
      ) : payments.isPending ? (
        <p className="text-body text-ink-3">{t('common.loading')}</p>
      ) : days.length === 0 ? (
        <EmptyState
          icon={Wallet}
          title={t('payments.empty')}
          action={
            !readOnly && <Button onClick={() => void navigate('/app/fee')}>{t('fee.title')}</Button>
          }
        />
      ) : (
        days.map(({ day, items }) => (
          <Card key={day} className="flex flex-col gap-1 p-4">
            <div className="flex items-center justify-between pb-1">
              <h2 className="text-caption font-semibold text-ink-2">
                {day === todayPK() ? t('payments.today') : formatDate(day, 'EEE, d MMM')}
              </h2>
              <span className="text-caption font-semibold text-ink-2 num">
                {formatRs(
                  items.filter((p) => !p.voided).reduce((s, p) => s + p.amount, 0),
                  grouping,
                )}
              </span>
            </div>
            <ul className="flex flex-col">
              {items.map((p) => {
                const m = names.get(p.member_id)
                const s = invoiceStatus(p)
                return (
                  <li key={p.id}>
                    <button
                      type="button"
                      onClick={() => setOpenId(p.id)}
                      className="flex w-full items-center gap-3 rounded-tile py-2.5 text-start transition-colors hover:bg-surface-2/60"
                    >
                      <Avatar name={m?.full_name ?? '?'} />
                      <div className="min-w-0 flex-1">
                        <p dir="auto" className="truncate text-title text-ink">
                          {m?.full_name ?? t('payments.unknownMember')}
                        </p>
                        <p className="truncate text-caption text-ink-3">
                          {dotJoin(
                            p.receipt_no,
                            t(`fee.methods.${p.method}`),
                            formatTime(p.paid_at),
                          )}
                          {p.screenshot_url && (
                            <ImageIcon
                              size={12}
                              aria-label={t('payments.hasScreenshot')}
                              className="ms-1 inline"
                            />
                          )}
                        </p>
                      </div>
                      <div className="shrink-0 text-end">
                        <p
                          className={cn(
                            'text-title num',
                            p.voided ? 'text-ink-3 line-through' : 'text-ink',
                          )}
                        >
                          +{formatRs(p.amount, grouping)}
                        </p>
                        {p.voided ? (
                          <StatusBadge status="overdue" label={t('payments.voided')} />
                        ) : s && s !== 'paid' ? (
                          <StatusBadge status={s as Status} label={t(`payments.status.${s}`)} />
                        ) : null}
                      </div>
                    </button>
                  </li>
                )
              })}
            </ul>
          </Card>
        ))
      )}

      <PaymentDetailSheet paymentId={openId} onClose={() => setOpenId(null)} />
    </div>
  )
}

function groupByDay(list: Payment[]) {
  const map = new Map<string, Payment[]>()
  for (const p of list) {
    const day = formatDate(p.paid_at, 'yyyy-MM-dd')
    map.set(day, [...(map.get(day) ?? []), p])
  }
  return [...map.entries()].map(([day, items]) => ({ day, items }))
}

/** Pending tab: every invoice still owed, oldest first, with "Collect". */
function PendingList({
  invoices,
  loading,
  names,
  onCollect,
}: {
  invoices: Invoice[]
  loading: boolean
  names: Map<string, { full_name: string }>
  onCollect: (memberId: string, invoiceId: string) => void
}) {
  const { t } = useTranslation()
  const { settings, readOnly } = useOwnerGym()
  const today = todayPK()
  if (loading) return <p className="text-body text-ink-3">{t('common.loading')}</p>
  if (invoices.length === 0) return <EmptyState icon={Wallet} title={t('payments.noPending')} />
  return (
    <Card className="flex flex-col p-4">
      <ul className="flex flex-col divide-y divide-border">
        {invoices.map((i) => {
          const status: Status =
            i.balance < i.amount_due ? 'partial' : i.due_date < today ? 'overdue' : 'pending'
          const name = names.get(i.member_id)?.full_name ?? t('payments.unknownMember')
          return (
            <li key={i.id} className="flex items-center gap-3 py-3">
              <Avatar name={name} />
              <div className="min-w-0 flex-1">
                <p dir="auto" className="truncate text-title text-ink">
                  {name}
                </p>
                <p className="truncate text-caption text-ink-3">
                  {i.description ?? t(`payments.invoiceTypes.${i.type}`)} ·{' '}
                  {t('payments.dueOn', { date: formatDate(i.due_date) })}
                </p>
                <StatusBadge status={status} label={t(`payments.status.${status}`)} />
              </div>
              <div className="flex shrink-0 flex-col items-end gap-1">
                <span className="text-title text-ink num">
                  {formatRs(i.balance, settings.digit_grouping)}
                </span>
                {!readOnly && (
                  <Button size="sm" onClick={() => onCollect(i.member_id, i.id)}>
                    {t('payments.collect')}
                  </Button>
                )}
              </div>
            </li>
          )
        })}
      </ul>
    </Card>
  )
}
