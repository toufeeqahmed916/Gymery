import {
  CalendarClock,
  ChevronRight,
  CircleCheck,
  Clock3,
  Download,
  Link2Off,
  MapPin,
  QrCode,
  ReceiptText,
  RefreshCw,
  Wallet,
} from 'lucide-react'
import { forwardRef, useEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useParams } from 'react-router'
import { toast } from 'sonner'
import { Avatar } from '@/components/shared/Avatar'
import { LanguageToggle } from '@/components/shared/LanguageToggle'
import { WhatsAppButton } from '@/components/shared/Misc'
import { ProgressRing } from '@/components/shared/RingChart'
import { isUnpaid } from '@/features/members/late'
import { StatusBadge, type Status } from '@/components/shared/StatusBadge'
import { Button } from '@/components/ui/button'
import { Sheet } from '@/components/ui/dialog'
import { useQrDataUrl } from '@/features/attendance/qr'
import { receiptImage, saveReceipt } from '@/features/payments/receipt'
import { cn } from '@/lib/cn'
import { formatDate, formatRs, formatTime } from '@/lib/format'
import { CardError, useMemberCard, type MemberCard } from './api'
import { CardGrowth } from './CardGrowth'

const CARD_STATUSES: Status[] = ['active', 'expiring', 'expired', 'frozen']
type Receipt = MemberCard['receipts'][number]

/**
 * Member card (§7.4): the private /m/:token page a member opens from WhatsApp.
 * No login, no Supabase session, dark theme, noindex. Read-only.
 */
export default function MemberCardPage() {
  const { token } = useParams()
  const card = useMemberCard(token)
  useDarkNoIndex()

  return (
    <div className="min-h-dvh bg-bg text-ink">
      <div className="mx-auto flex w-full max-w-md flex-col gap-4 px-5 pt-5 pb-10">
        {card.isPending && <CardSkeleton />}
        {card.isLoadingError && (
          <CardProblem error={card.error} onRetry={() => void card.refetch()} />
        )}
        {card.data && <CardBody card={card.data} />}
      </div>
    </div>
  )
}

/** Dark theme + noindex only while this page is open; restores the owner's choice afterwards. */
function useDarkNoIndex() {
  useEffect(() => {
    const html = document.documentElement
    const wasDark = html.classList.contains('dark')
    html.classList.add('dark')
    const meta = document.createElement('meta')
    meta.name = 'robots'
    meta.content = 'noindex, nofollow'
    document.head.append(meta)
    return () => {
      if (!wasDark) html.classList.remove('dark')
      meta.remove()
    }
  }, [])
}

function CardBody({ card }: { card: MemberCard }) {
  const { t } = useTranslation()
  const { gym, member, membership } = card
  const late = !!membership && isUnpaid({ status: member.status, days_left: membership.days_left })
  const status: Status = late
    ? 'unpaid'
    : CARD_STATUSES.includes(member.status as Status)
      ? (member.status as Status)
      : 'expired'
  const [receipt, setReceipt] = useState<Receipt | null>(null)

  return (
    <>
      <header className="flex items-center gap-3">
        <Avatar name={gym.name} src={gym.logo_url} size={40} className="rounded-xl" />
        <p dir="auto" className="min-w-0 flex-1 truncate font-display text-title font-bold">
          {gym.name}
        </p>
        <LanguageToggle className="shrink-0" />
      </header>

      {/* hero: who, plan, days left */}
      <section className="relative overflow-hidden rounded-hero bg-gradient-dark-hero p-5 text-white">
        <div className="flex items-center gap-3">
          <Avatar name={member.full_name} src={member.photo_url} size={56} />
          <div className="min-w-0 flex-1">
            <h1 dir="auto" className="truncate font-display text-h1 font-bold">
              {member.full_name}
            </h1>
            <p className="text-caption text-white/70 num">
              {t('card.memberCode', { code: member.member_code })}
            </p>
          </div>
        </div>
        {membership ? (
          <div className="mt-5 flex items-center gap-4 rounded-tile bg-white/10 p-4">
            <ProgressRing
              value={
                late ? 1 : Math.max(membership.days_left, 0) / Math.max(membership.total_days, 1)
              }
              size={84}
              stroke={7}
              color={status === 'expired' || late ? 'var(--danger)' : 'var(--accent)'}
              trackColor="rgba(255,255,255,0.14)"
            >
              <div className="text-center leading-none">
                <p className="font-brand text-h1 font-bold num">
                  {late ? -membership.days_left : Math.max(membership.days_left, 0)}
                </p>
                <p className="mt-0.5 text-[10px] font-semibold text-white/70 uppercase">
                  {t(late ? 'membership.daysLateShort' : 'membership.daysLeftShort')}
                </p>
              </div>
            </ProgressRing>
            <div className="min-w-0 flex-1">
              <p dir="auto" className="truncate text-title">
                {membership.plan_name}
              </p>
              <p className="text-caption text-white/75">
                {status === 'expired' || late
                  ? t('card.expiredOn', { date: formatDate(membership.end_date, 'd MMM yyyy') })
                  : t('membership.validTill', {
                      date: formatDate(membership.end_date, 'd MMM yyyy'),
                    })}
              </p>
              <StatusBadge status={status} className="mt-1" />
            </div>
          </div>
        ) : (
          <p className="mt-5 rounded-tile bg-white/10 p-4 text-body text-white/80">
            {t('card.noPlan')}
          </p>
        )}
      </section>

      <QrSection code={member.member_code} />

      {card.dues > 0 && <DuesSection card={card} />}

      <CardGrowth card={card} />

      <Section icon={ReceiptText} title={t('card.receipts')}>
        {card.receipts.length === 0 ? (
          <p className="text-body text-ink-3">{t('card.noReceipts')}</p>
        ) : (
          <ul className="-mx-2 flex flex-col">
            {card.receipts.map((r) => (
              <li key={r.receipt_no}>
                <button
                  type="button"
                  onClick={() => setReceipt(r)}
                  className="flex min-h-14 w-full items-center gap-3 rounded-tile px-2 py-2 text-start hover:bg-surface-2"
                >
                  <div className="min-w-0 flex-1">
                    <p dir="auto" className="truncate text-body font-semibold text-ink">
                      {r.description ?? r.receipt_no}
                    </p>
                    <p className="text-caption text-ink-3 num">
                      {r.receipt_no} · {formatDate(r.paid_at)}
                    </p>
                  </div>
                  <span className="text-body font-semibold text-ink num">{formatRs(r.amount)}</span>
                  <ChevronRight
                    size={18}
                    aria-hidden="true"
                    className="text-ink-3 rtl:rotate-180"
                  />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <GymInfo gym={gym} />

      <p className="pt-2 text-center text-caption text-ink-3">{t('app.poweredBy')}</p>

      <Sheet open={!!receipt} onClose={() => setReceipt(null)} title={t('payments.receipt.title')}>
        {receipt && <ReceiptView card={card} r={receipt} />}
      </Sheet>
    </>
  )
}

function Section({
  icon: Icon,
  title,
  children,
  className,
}: {
  icon: typeof Wallet
  title: string
  children: ReactNode
  className?: string
}) {
  return (
    <section className={cn('rounded-card border border-border bg-surface p-5', className)}>
      <h2 className="mb-3 flex items-center gap-2 font-display text-h2 text-ink">
        <Icon size={19} aria-hidden="true" className="text-accent-strong" />
        {title}
      </h2>
      {children}
    </section>
  )
}

function QrSection({ code }: { code: string }) {
  const { t } = useTranslation()
  const qr = useQrDataUrl(code)
  return (
    <Section icon={QrCode} title={t('card.qrTitle')}>
      <div className="mx-auto w-full max-w-[280px] rounded-tile bg-white p-4">
        {qr.data ? (
          <img
            src={qr.data}
            alt={t('card.qrAlt', { code })}
            className="aspect-square w-full [image-rendering:pixelated]"
          />
        ) : (
          <div className="aspect-square w-full animate-pulse rounded-lg bg-[#F3EEF4]" />
        )}
        <p className="mt-2 text-center font-display text-h2 font-bold tracking-[0.2em] text-[#1D1020] num">
          {code}
        </p>
      </div>
      <p className="mt-3 text-center text-caption text-ink-3">{t('card.qrHint')}</p>
    </Section>
  )
}

function DuesSection({ card }: { card: MemberCard }) {
  const { t } = useTranslation()
  const { gym, member } = card
  return (
    <Section icon={Wallet} title={t('card.duesTitle')}>
      <p className="font-brand text-display-lg font-bold text-warning num">{formatRs(card.dues)}</p>
      {gym.payment_accounts && (
        <>
          <p className="mt-3 text-caption text-ink-3">{t('card.payTo')}</p>
          <p
            dir="auto"
            className="mt-1 rounded-tile bg-surface-2 px-3.5 py-3 text-body whitespace-pre-line text-ink-2"
          >
            {gym.payment_accounts}
          </p>
        </>
      )}
      {gym.whatsapp_phone && (
        <WhatsAppButton
          block
          className="mt-4"
          label={t('card.sendScreenshot')}
          phone={gym.whatsapp_phone}
          text={t('card.screenshotMessage', {
            name: member.full_name,
            code: member.member_code,
            amount: formatRs(card.dues),
          })}
        />
      )}
    </Section>
  )
}

function to12h(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number)
  if (Number.isNaN(h) || Number.isNaN(m)) return hhmm
  const d = new Date(2000, 0, 1, h, m)
  return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
}

function GymInfo({ gym }: { gym: MemberCard['gym'] }) {
  const { t } = useTranslation()
  const open = gym.timings?.open
  const close = gym.timings?.close
  const off = gym.weekly_off ?? []
  const place = [gym.address, gym.city].filter(Boolean).join(', ')
  if (!open && !close && off.length === 0 && !place) return null

  return (
    <Section icon={Clock3} title={t('card.timings')}>
      <dl className="flex flex-col gap-2.5 text-body">
        {open && close && (
          <div className="flex items-center gap-2.5">
            <dt className="sr-only">{t('card.timings')}</dt>
            <Clock3 size={16} aria-hidden="true" className="shrink-0 text-ink-3" />
            <dd className="text-ink num" dir="ltr">
              {to12h(open)} – {to12h(close)}
            </dd>
          </div>
        )}
        {off.length > 0 && (
          <div className="flex items-center gap-2.5">
            <dt className="sr-only">{t('settings.profile.weeklyOff')}</dt>
            <CalendarClock size={16} aria-hidden="true" className="shrink-0 text-ink-3" />
            <dd className="text-ink-2">
              {t('card.closedOn', {
                days: off.map((d) => t(`settings.days.${d}` as 'settings.days.0')).join(', '),
              })}
            </dd>
          </div>
        )}
        {place && (
          <div className="flex items-center gap-2.5">
            <dt className="sr-only">{t('settings.profile.address')}</dt>
            <MapPin size={16} aria-hidden="true" className="shrink-0 text-ink-3" />
            <dd dir="auto" className="text-ink-2">
              {place}
            </dd>
          </div>
        )}
      </dl>
    </Section>
  )
}

// ---------------------------------------------------------------- receipt picture

function ReceiptView({ card, r }: { card: MemberCard; r: Receipt }) {
  const { t } = useTranslation()
  const ref = useRef<HTMLDivElement>(null)
  const [busy, setBusy] = useState(false)

  const save = async () => {
    if (!ref.current) return
    setBusy(true)
    try {
      saveReceipt(await receiptImage(ref.current), `${r.receipt_no}.png`)
    } catch (err) {
      console.error(err)
      toast.error(t('errors.generic'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col items-center gap-4">
      <MemberReceipt ref={ref} card={card} r={r} />
      <Button variant="secondary" size="lg" block disabled={busy} onClick={() => void save()}>
        <Download size={18} aria-hidden="true" />
        {t('qr.save')}
      </Button>
    </div>
  )
}

/** Same look as the owner's receipt picture, built from the card's safe fields. */
const MemberReceipt = forwardRef<HTMLDivElement, { card: MemberCard; r: Receipt }>(
  function MemberReceipt({ card, r }, ref) {
    const { t } = useTranslation()
    const rows: [string, string][] = [
      [t('payments.receipt.member'), `${card.member.full_name} · ${card.member.member_code}`],
      [t('payments.receipt.date'), `${formatDate(r.paid_at)} · ${formatTime(r.paid_at)}`],
      [t('payments.receipt.method'), t(`fee.methods.${r.method}`)],
    ]
    if (r.description) rows.push([t('payments.receipt.for'), r.description])
    if (r.valid_till) rows.push([t('payments.receipt.validTill'), formatDate(r.valid_till)])

    return (
      <div
        ref={ref}
        className="w-[320px] max-w-full overflow-hidden rounded-[20px] border border-[#ECE5EE] bg-white p-5 text-[#1D1020]"
      >
        <div className="flex items-center gap-3">
          <Avatar name={card.gym.name} src={card.gym.logo_url} size={40} className="rounded-xl" />
          <p dir="auto" className="min-w-0 flex-1 truncate font-display text-title font-bold">
            {card.gym.name}
          </p>
        </div>
        <div className="mt-4 flex items-center justify-between border-t border-dashed border-[#ECE5EE] pt-4">
          <p className="text-caption font-semibold tracking-wide text-[#716475] uppercase">
            {t('payments.receipt.title')}
          </p>
          <p className="text-caption font-semibold num">{r.receipt_no}</p>
        </div>
        <p className="mt-2 font-brand text-display-lg font-bold num">{formatRs(r.amount)}</p>
        <p className="flex items-center gap-1 text-caption font-semibold text-[#2A7549]">
          <CircleCheck size={14} aria-hidden="true" />
          {t('payments.receipt.received')}
        </p>
        <dl className="mt-4 flex flex-col gap-2 border-t border-dashed border-[#ECE5EE] pt-4">
          {rows.map(([k, v]) => (
            <div key={k} className="flex justify-between gap-3 text-caption">
              <dt className="shrink-0 text-[#716475]">{k}</dt>
              <dd dir="auto" className="min-w-0 text-end font-semibold break-words">
                {v}
              </dd>
            </div>
          ))}
        </dl>
        {card.gym.receipt_footer && (
          <p dir="auto" className="mt-4 text-center text-caption text-[#4F4153]">
            {card.gym.receipt_footer}
          </p>
        )}
        <p className="mt-3 text-center text-[10px] text-[#716475]">{t('app.poweredBy')}</p>
      </div>
    )
  },
)

// ---------------------------------------------------------------- states

function CardSkeleton() {
  return (
    <div aria-busy="true" className="flex flex-col gap-4">
      <div className="h-10 w-40 animate-pulse rounded-full bg-surface-2" />
      <div className="h-52 animate-pulse rounded-hero bg-surface-2" />
      <div className="h-80 animate-pulse rounded-card bg-surface-2" />
    </div>
  )
}

function CardProblem({ error, onRetry }: { error: Error; onRetry: () => void }) {
  const { t } = useTranslation()
  const kind = error instanceof CardError ? error.kind : 'failed'
  return (
    <div className="flex min-h-[70dvh] flex-col items-center justify-center gap-4 text-center">
      <div className="self-end">
        <LanguageToggle />
      </div>
      <span className="grid size-16 place-items-center rounded-full bg-surface-2 text-ink-2">
        {kind === 'not_found' ? (
          <Link2Off size={28} aria-hidden="true" />
        ) : (
          <RefreshCw size={28} aria-hidden="true" />
        )}
      </span>
      <h1 className="font-display text-h1 text-ink">{t(`card.problem.${kind}.title`)}</h1>
      <p className="max-w-xs text-body text-ink-2">{t(`card.problem.${kind}.body`)}</p>
      {kind !== 'not_found' && (
        <Button variant="secondary" size="lg" onClick={onRetry}>
          <RefreshCw size={18} aria-hidden="true" />
          {t('common.retry')}
        </Button>
      )}
    </div>
  )
}
