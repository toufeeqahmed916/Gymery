import { getDaysInMonth, parseISO } from 'date-fns'
import {
  Bell,
  CalendarCheck,
  CalendarClock,
  ChevronRight,
  CircleAlert,
  Clock3,
  MessageCircle,
  ScanLine,
  UserPlus,
  UserRoundSearch,
  UserX,
  Wallet,
  type LucideIcon,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { Avatar } from '@/components/shared/Avatar'
import { HeroCard } from '@/components/shared/HeroCard'
import { QuickActions } from '@/components/shared/QuickActions'
import { TransactionRow } from '@/components/shared/Rows'
import { TrendChart } from '@/components/shared/TrendChart'
import { Card, SectionHeader } from '@/components/ui/card'
import { useOwnerGym } from '@/features/app/owner'
import { useDayCheckins } from '@/features/attendance/api'
import { useMessageQueue, summarize } from '@/features/messages/api'
import { useMembers, usePhotoUrls } from '@/features/members/api'
import { matchesFilter } from '@/features/members/lib'
import { PaymentDetailSheet } from '@/features/payments/PaymentDetailSheet'
import { cn } from '@/lib/cn'
import {
  dotJoin,
  formatCompactRs,
  formatDate,
  formatNumber,
  formatRs,
  formatTime,
  todayPK,
} from '@/lib/format'
import { useCollectionTrend, useDashboard, useLatestPayments } from './api'

/** Home (§7.2.2): hero, quick actions, today's to-do, check-ins, trend, latest payments. */
export default function HomePage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { gym, settings, readOnly } = useOwnerGym()
  const grouping = settings.digit_grouping
  const today = todayPK()

  const dash = useDashboard(gym.id)
  const trend = useCollectionTrend(gym.id)
  const latest = useLatestPayments(gym.id)
  const checkins = useDayCheckins(gym.id, today)
  const messages = useMessageQueue(gym.id, !readOnly)
  const members = useMembers(gym.id)
  const [openPayment, setOpenPayment] = useState<string | null>(null)

  const byId = useMemo(() => new Map((members.data ?? []).map((m) => [m.id, m])), [members.data])
  const unpaid = members.data?.filter((m) => matchesFilter(m, 'unpaid')).length
  // Said "I will pay on …" and that day is here (or gone)
  const promisedNow = members.data?.filter(
    (m) => matchesFilter(m, 'promised') && !!m.pay_by && m.pay_by <= today,
  ).length
  const queue = summarize(messages.data, today)
  const d = dash.data

  const day = parseISO(today)
  const daysLeft = getDaysInMonth(day) - day.getDate()
  const expected = Math.max(d?.expected_month ?? 0, d?.collected_month ?? 0)
  const percent = expected > 0 ? Math.round(((d?.collected_month ?? 0) / expected) * 100) : 0
  const count = (n: number | undefined) => (n === undefined ? '–' : formatNumber(n, grouping))

  const go = (to: string) => () => void navigate(to)
  const blocked = () => undefined

  const vsLast = trend.data
    ? trend.data.lastMonthSameDay > 0
      ? t('home.vsLastMonth', {
          percent: Math.round(
            ((trend.data.thisMonth - trend.data.lastMonthSameDay) / trend.data.lastMonthSameDay) *
              100,
          ),
        })
      : t('home.trendNoLastMonth')
    : null

  return (
    <div className="flex flex-col gap-5 lg:grid lg:grid-cols-12 lg:items-start">
      <HeroCard
        className="lg:col-span-8 lg:col-start-1 lg:row-start-1"
        greeting={t('home.greeting')}
        title={gym.name}
        monthLabel={formatDate(today, 'MMM yyyy')}
        label={t('home.collectedThisMonth')}
        amount={d?.collected_month ?? 0}
        countUp={!!d}
        subline={t('home.expectedLine', {
          expected: formatRs(expected, grouping),
          percent,
          days: daysLeft,
        })}
        progress={expected > 0 ? (d?.collected_month ?? 0) / expected : 0}
        onBell={go('/app/messages')}
        bellCount={queue.toSend}
        bellLabel={t('messages.title')}
        stats={[
          { label: t('home.dueToday'), value: count(d?.due_today) },
          { label: t('home.expiring7d'), value: count(d?.expiring) },
          {
            label: t('home.pending'),
            value: d ? formatCompactRs(d.pending_amount, grouping) : '–',
            delta: d?.pending_members
              ? { text: t('home.members', { count: d.pending_members }), direction: 'flat' }
              : undefined,
          },
        ]}
      />

      <QuickActions
        className="lg:col-span-8 lg:col-start-1 lg:row-start-2"
        actions={[
          {
            key: 'add',
            label: t('actions.addMember'),
            icon: UserPlus,
            onClick: readOnly ? blocked : go('/app/members/new'),
          },
          {
            key: 'fee',
            label: t('actions.collectFee'),
            icon: Wallet,
            onClick: readOnly ? blocked : go('/app/fee'),
          },
          {
            key: 'checkin',
            label: t('actions.checkIn'),
            icon: ScanLine,
            onClick: readOnly ? blocked : go('/app/checkin'),
          },
          {
            key: 'reminders',
            label: t('actions.reminders'),
            icon: Bell,
            onClick: go('/app/messages'),
          },
        ]}
      />

      <Card className="flex flex-col gap-1 px-3 py-4 lg:col-span-4 lg:col-start-9 lg:row-span-2 lg:row-start-1">
        <SectionHeader title={t('home.today')} className="px-2 pb-1" />
        <TodayRow
          icon={MessageCircle}
          label={t('home.messagesRow')}
          value={
            messages.data
              ? queue.today > 0
                ? t('home.messagesProgress', { sent: queue.sent, total: queue.today })
                : '0'
              : '–'
          }
          highlight={queue.toSend > 0}
          onClick={go('/app/messages')}
        />
        <TodayRow
          icon={Wallet}
          label={t('home.feesDueToday')}
          value={count(d?.due_today)}
          highlight={!!d?.due_today}
          onClick={go('/app/members?filter=dues')}
        />
        <TodayRow
          icon={CircleAlert}
          label={t('home.unpaid')}
          value={count(unpaid)}
          highlight={!!unpaid}
          onClick={go('/app/members?filter=unpaid')}
        />
        {!!promisedNow && (
          <TodayRow
            icon={CalendarCheck}
            label={t('home.promised')}
            value={count(promisedNow)}
            highlight
            onClick={go('/app/members?filter=promised')}
          />
        )}
        <TodayRow
          icon={CalendarClock}
          label={t('home.expiringInDays', { count: settings.expiring_days })}
          value={count(d?.expiring)}
          highlight={!!d?.expiring}
          onClick={go('/app/members?filter=expiring')}
        />
        <TodayRow
          icon={UserX}
          label={t('home.inactiveDays', { count: settings.inactive_days })}
          value={count(d?.inactive)}
          highlight={!!d?.inactive}
          onClick={go('/app/members?filter=inactive')}
        />
        {!!d?.new_leads && (
          <TodayRow
            icon={UserRoundSearch}
            label={t('home.newLeads')}
            value={count(d.new_leads)}
            highlight
            onClick={go('/app/leads?stage=new')}
          />
        )}
        {!!d?.trials_ending && (
          <TodayRow
            icon={Clock3}
            label={t('home.trialsEnding')}
            value={count(d.trials_ending)}
            highlight
            onClick={go('/app/leads?stage=trial')}
          />
        )}
      </Card>

      <Card className="flex flex-col gap-4 lg:col-span-8 lg:col-start-1 lg:row-start-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <SectionHeader title={t('home.trendTitle')} />
            {vsLast && <p className="text-caption text-ink-3">{vsLast}</p>}
          </div>
          <div className="flex shrink-0 flex-col items-end gap-1 text-caption text-ink-3">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-0.5 w-4 rounded-full bg-accent-strong" aria-hidden="true" />
              {t('home.thisMonth')}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-4 border-t-2 border-dashed border-ink-3" aria-hidden="true" />
              {t('home.lastMonth')}
            </span>
          </div>
        </div>
        {trend.data ? (
          <TrendChart data={trend.data.points} ariaLabel={t('home.trendTitle')} height={170} />
        ) : trend.isLoadingError ? (
          <p className="grid h-[170px] place-items-center rounded-tile bg-surface-2 px-4 text-center text-body text-ink-3">
            {t('errors.generic')}
          </p>
        ) : (
          <div className="h-[170px] animate-pulse rounded-tile bg-surface-2" />
        )}
      </Card>

      <Card className="flex flex-col gap-2 lg:col-span-4 lg:col-start-9 lg:row-span-2 lg:row-start-3">
        <SectionHeader
          title={t('home.checkinsTitle')}
          action={<ViewAll onClick={go('/app/attendance')} />}
        />
        <p className="font-display text-display-lg text-ink num">
          {checkins.data ? formatNumber(checkins.data.length, grouping) : '–'}
        </p>
        {checkins.data?.length === 0 && (
          <p className="text-body text-ink-3">{t('home.noCheckins')}</p>
        )}
        <CheckinList
          gymId={gym.id}
          rows={(checkins.data ?? []).slice(0, 5).map((c) => ({
            id: c.id,
            at: c.checked_at,
            member: byId.get(c.member_id),
          }))}
          fallbackName={t('attendance.removedMember')}
        />
      </Card>

      <Card className="flex flex-col gap-1 lg:col-span-8 lg:col-start-1 lg:row-start-4">
        <SectionHeader
          title={t('home.latestPayments')}
          action={<ViewAll onClick={go('/app/payments')} />}
        />
        {latest.data?.length === 0 && (
          <p className="py-3 text-body text-ink-3">{t('home.noPayments')}</p>
        )}
        <ul className="flex flex-col divide-y divide-border">
          {(latest.data ?? []).map((p) => {
            const name = byId.get(p.member_id)?.full_name ?? '–'
            return (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() => setOpenPayment(p.id)}
                  className="w-full rounded-tile text-start hover:bg-surface-2/60"
                >
                  <TransactionRow
                    name={name}
                    title={name}
                    subline={dotJoin(p.receipt_no, formatDate(p.paid_at, 'd MMM, h:mm a'))}
                    amount={p.amount}
                    meta={p.voided ? t('payments.voided') : t(`fee.methods.${p.method}`)}
                    className={cn(p.voided && '[&_p.num]:text-ink-3 [&_p.num]:line-through')}
                  />
                </button>
              </li>
            )
          })}
        </ul>
      </Card>

      <PaymentDetailSheet paymentId={openPayment} onClose={() => setOpenPayment(null)} />
    </div>
  )
}

function ViewAll({ onClick }: { onClick: () => void }) {
  const { t } = useTranslation()
  return (
    <button
      type="button"
      onClick={onClick}
      className="min-h-11 px-1 text-caption font-semibold text-accent-strong"
    >
      {t('common.viewAll')}
    </button>
  )
}

function TodayRow({
  icon: Icon,
  label,
  value,
  highlight,
  onClick,
}: {
  icon: LucideIcon
  label: string
  value: string
  highlight?: boolean
  onClick?: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!onClick}
      className="flex min-h-14 w-full items-center gap-3 rounded-tile px-2 text-start hover:bg-surface-2 disabled:hover:bg-transparent"
    >
      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary-soft text-accent-strong">
        <Icon size={19} aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1 text-body font-medium text-ink">{label}</span>
      <span
        className={cn(
          'text-title whitespace-nowrap num',
          highlight ? 'font-semibold text-ink' : 'text-ink-3',
        )}
      >
        {value}
      </span>
      {onClick && (
        <ChevronRight size={16} className="shrink-0 text-ink-3 rtl:rotate-180" aria-hidden="true" />
      )}
    </button>
  )
}

function CheckinList({
  gymId,
  rows,
  fallbackName,
}: {
  gymId: string
  rows: {
    id: string
    at: string
    member: { full_name: string; photo_url: string | null } | undefined
  }[]
  fallbackName: string
}) {
  const photos = usePhotoUrls(
    gymId,
    rows.map((r) => r.member?.photo_url),
  )
  if (rows.length === 0) return null
  return (
    <ul className="flex flex-col">
      {rows.map((r) => (
        <li key={r.id} className="flex items-center gap-3 py-2">
          <Avatar
            name={r.member?.full_name ?? fallbackName}
            src={r.member?.photo_url ? photos.data?.[r.member.photo_url] : null}
            size={36}
          />
          <span dir="auto" className="min-w-0 flex-1 truncate text-body font-medium text-ink">
            {r.member?.full_name ?? fallbackName}
          </span>
          <span className="text-caption text-ink-3 num">{formatTime(r.at)}</span>
        </li>
      ))}
    </ul>
  )
}
