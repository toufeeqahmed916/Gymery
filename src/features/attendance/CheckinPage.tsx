import {
  CalendarCheck,
  CircleAlert,
  CircleCheck,
  CircleX,
  Clock3,
  CloudOff,
  Flame,
  Snowflake,
  Wifi,
  WifiOff,
  X,
  type LucideIcon,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { toast } from 'sonner'
import { Avatar } from '@/components/shared/Avatar'
import { SegmentedControl } from '@/components/shared/SegmentedControl'
import { StatusBadge } from '@/components/shared/StatusBadge'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/input'
import { useOwnerGym } from '@/features/app/owner'
import { useMembers, usePhotoUrls } from '@/features/members/api'
import { cn } from '@/lib/cn'
import { errorMessage } from '@/lib/errors'
import { isUnpaid } from '@/features/members/late'
import { memberBadge } from '@/features/members/lib'
import { PayBySheet } from '@/features/members/PayBySheet'
import { daysLeft, dotJoin, formatDate, formatTime, todayPK } from '@/lib/format'
import type { CachedMember } from '@/offline/db'
import { cachedMembersByPhoneEnd, useOnline } from '@/offline/queue'
import { useCheckin, useDayCheckins, type CheckinOutcome, type CheckinTarget } from './api'
import { codeFromScan, ScannerError, startScanner, type ScanProblem } from './scanner'

type Mode = 'scan' | 'digits'
type Shown = CheckinOutcome & { target: CheckinTarget; source: 'qr' | 'manual' }

/** Same QR seen again within this window is ignored (the member is still holding it up). */
const SAME_CODE_MS = 6000

/**
 * Check-in mode (§7.2.8): full-screen kiosk on the desk phone. Scan the member's
 * QR, or type the last 4 phone digits. Works offline from the cached member list.
 */
export default function CheckinPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { gym, settings, readOnly } = useOwnerGym()
  const online = useOnline()
  const checkin = useCheckin(gym.id, settings)
  const [mode, setMode] = useState<Mode>('scan')
  const [result, setResult] = useState<Shown | null>(null)
  const [pending, setPending] = useState(false)
  const [digits, setDigits] = useState('')
  const busy = useRef(false)
  const lastCode = useRef<{ code: string; at: number } | null>(null)

  // Keeps the offline member copy fresh while the desk is online.
  useMembers(gym.id)
  const today = useDayCheckins(gym.id, todayPK())

  const exit = () => {
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0
    if (idx > 0) void navigate(-1)
    else void navigate('/app')
  }

  const run = async (target: CheckinTarget, source: 'qr' | 'manual', allowExpired = false) => {
    if (busy.current) return
    busy.current = true
    setPending(true)
    try {
      const r = await checkin(target, { source, allowExpired })
      setResult({ ...r, target, source })
      const good = r.result === 'checked_in' || r.result === 'already'
      navigator.vibrate?.(good ? 80 : [70, 60, 70])
    } catch (err) {
      console.error(err)
      toast.error(errorMessage(err))
    } finally {
      busy.current = false
      setPending(false)
    }
  }

  const onScan = (text: string) => {
    if (result || busy.current) return
    const code = codeFromScan(text)
    if (!code) return
    const now = Date.now()
    if (lastCode.current?.code === code && now - lastCode.current.at < SAME_CODE_MS) return
    lastCode.current = { code, at: now }
    void run({ code }, 'qr')
  }

  const next = () => {
    setResult(null)
    setDigits('')
  }

  // Good results clear themselves so the next member can scan straight away.
  useEffect(() => {
    if (!result || result.result === 'expired' || result.result === 'frozen') return
    const timer = window.setTimeout(next, result.result === 'not_found' ? 3500 : 4500)
    return () => window.clearTimeout(timer)
  }, [result])

  const count = today.data?.length

  return (
    <div className="dark fixed inset-0 z-[60] flex flex-col overflow-y-auto bg-bg text-ink">
      <header className="flex items-center gap-3 px-5 pt-5">
        <button
          type="button"
          onClick={exit}
          aria-label={t('checkin.exit')}
          className="btn-3d btn-3d-secondary grid size-11 shrink-0 place-items-center rounded-full"
        >
          <X size={20} aria-hidden="true" />
        </button>
        <div className="min-w-0 flex-1">
          <h1 className="truncate font-display text-h1">{t('checkin.title')}</h1>
          <p dir="auto" className="truncate text-caption text-ink-3">
            {gym.name}
          </p>
          {count !== undefined && (
            <p className="text-caption font-semibold text-ink-2">
              {t('checkin.todayCount', { count })}
            </p>
          )}
        </div>
        <span
          className={cn(
            'inline-flex items-center gap-1.5 text-caption font-semibold',
            online ? 'text-success' : 'text-warning',
          )}
        >
          {online ? (
            <Wifi size={16} aria-hidden="true" />
          ) : (
            <WifiOff size={16} aria-hidden="true" />
          )}
          {online ? t('checkin.online') : t('checkin.offline')}
        </span>
      </header>

      <div className="mx-auto flex w-full max-w-md flex-1 flex-col gap-5 px-5 py-5">
        {readOnly ? (
          <p className="flex items-start gap-2 rounded-card bg-surface p-4 text-body text-danger">
            <CircleAlert size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
            {t('checkin.readOnly')}
          </p>
        ) : (
          <>
            <SegmentedControl
              label={t('checkin.title')}
              value={mode}
              onChange={(m) => {
                setMode(m)
                setDigits('')
              }}
              options={[
                { value: 'scan', label: t('checkin.scan') },
                { value: 'digits', label: t('checkin.digits') },
              ]}
            />
            {mode === 'scan' ? (
              <ScannerView onCode={onScan} />
            ) : (
              <DigitsView
                gymId={gym.id}
                digits={digits}
                onDigits={setDigits}
                disabled={pending}
                onPick={(m) => void run({ memberId: m.id }, 'manual')}
              />
            )}
          </>
        )}
      </div>

      {result && (
        <ResultView
          result={result}
          gymId={gym.id}
          pending={pending}
          onNext={next}
          onLetIn={() =>
            void run(
              result.member ? { memberId: result.member.id } : result.target,
              result.source,
              true,
            )
          }
          canPromise={online}
          onPromised={() =>
            void run(
              result.member ? { memberId: result.member.id } : result.target,
              result.source,
              true,
            )
          }
          onCollect={() => result.member && void navigate(`/app/fee?member=${result.member.id}`)}
        />
      )}
    </div>
  )
}

// ---------------------------------------------------------------- scanner

function ScannerView({ onCode }: { onCode: (text: string) => void }) {
  const { t } = useTranslation()
  const video = useRef<HTMLVideoElement>(null)
  const latest = useRef(onCode)
  const [state, setState] = useState<'starting' | 'ready' | ScanProblem>('starting')
  const [slow, setSlow] = useState(false)

  useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), 6000)
    return () => window.clearTimeout(timer)
  }, [])

  useEffect(() => {
    latest.current = onCode
  })

  useEffect(() => {
    const el = video.current
    if (!el) return
    let stop: (() => void) | null = null
    let cancelled = false
    startScanner(el, (text) => latest.current(text))
      .then((s) => {
        if (cancelled) s()
        else {
          stop = s
          setState('ready')
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) setState(err instanceof ScannerError ? err.problem : 'unavailable')
      })
    return () => {
      cancelled = true
      stop?.()
    }
  }, [])

  const problem =
    state === 'insecure'
      ? t('checkin.needsHttps')
      : state === 'denied'
        ? t('checkin.cameraDenied')
        : state === 'unavailable'
          ? t('checkin.noCamera')
          : null

  return (
    <div className="flex flex-col gap-3">
      <div className="relative aspect-square w-full overflow-hidden rounded-hero bg-surface">
        <video
          ref={video}
          muted
          playsInline
          className={cn('size-full object-cover', problem && 'hidden')}
        />
        {/* scan frame */}
        {!problem && (
          <div aria-hidden="true" className="pointer-events-none absolute inset-[14%]">
            {[
              'start-0 top-0 border-s-4 border-t-4 rounded-ss-[22px]',
              'end-0 top-0 border-e-4 border-t-4 rounded-se-[22px]',
              'start-0 bottom-0 border-s-4 border-b-4 rounded-es-[22px]',
              'end-0 bottom-0 border-e-4 border-b-4 rounded-ee-[22px]',
            ].map((c) => (
              <span key={c} className={cn('absolute size-12 border-brand-300', c)} />
            ))}
          </div>
        )}
        {problem && (
          <div className="absolute inset-0 grid place-items-center p-6 text-center">
            <p className="flex flex-col items-center gap-3 text-body text-ink-2">
              <CircleAlert size={32} className="text-warning" aria-hidden="true" />
              {problem}
            </p>
          </div>
        )}
      </div>
      {!problem && (
        <p className="text-center text-body text-ink-2" aria-live="polite">
          {state !== 'starting'
            ? t('checkin.pointCamera')
            : slow
              ? t('checkin.slowCamera')
              : t('checkin.starting')}
        </p>
      )}
    </div>
  )
}

// ---------------------------------------------------------------- phone digits

function DigitsView({
  gymId,
  digits,
  onDigits,
  onPick,
  disabled,
}: {
  gymId: string
  digits: string
  onDigits: (d: string) => void
  onPick: (m: CachedMember) => void
  disabled: boolean
}) {
  const { t } = useTranslation()
  const [found, setFound] = useState<{ digits: string; rows: CachedMember[] } | null>(null)

  useEffect(() => {
    if (digits.length !== 4) return
    let live = true
    void cachedMembersByPhoneEnd(gymId, digits).then((rows) => {
      if (live) setFound({ digits, rows })
    })
    return () => {
      live = false
    }
  }, [gymId, digits])

  const rows = digits.length === 4 && found?.digits === digits ? found.rows : null

  return (
    <div className="flex flex-col gap-4">
      <Field
        label={t('checkin.digitsLabel')}
        hint={t('checkin.digitsHint')}
        inputMode="numeric"
        autoComplete="off"
        maxLength={4}
        value={digits}
        onChange={(e) => onDigits(e.target.value.replace(/\D/g, '').slice(0, 4))}
        className="[&_input]:text-center [&_input]:font-display [&_input]:text-h1 [&_input]:tracking-[0.5em]"
      />
      {rows && rows.length === 0 && (
        <p className="text-center text-body text-ink-3">{t('checkin.noMatch', { digits })}</p>
      )}
      {rows && rows.length > 0 && (
        <ul className="flex flex-col gap-2">
          {rows.map((m) => (
            <li key={m.id}>
              <button
                type="button"
                disabled={disabled}
                onClick={() => onPick(m)}
                className="flex min-h-16 w-full items-center gap-3 rounded-tile bg-surface px-3 text-start hover:bg-surface-2 disabled:opacity-60"
              >
                <Avatar name={m.full_name} size={40} />
                <span className="min-w-0 flex-1">
                  <span dir="auto" className="block truncate text-title">
                    {m.full_name}
                  </span>
                  <span className="block text-caption text-ink-3">
                    {dotJoin(m.member_code, m.plan_name)}
                  </span>
                </span>
                <StatusBadge
                  status={memberBadge({
                    status: m.status,
                    active: true,
                    days_left: m.end_date ? daysLeft(m.end_date) : null,
                  })}
                />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

// ---------------------------------------------------------------- result

function ResultView({
  result,
  gymId,
  pending,
  onNext,
  onLetIn,
  canPromise,
  onPromised,
  onCollect,
}: {
  result: Shown
  gymId: string
  pending: boolean
  onNext: () => void
  onLetIn: () => void
  canPromise: boolean
  /** The pay-by date is saved: check the member in */
  onPromised: () => void
  onCollect: () => void
}) {
  const { t } = useTranslation()
  const [promising, setPromising] = useState(false)
  const m = result.member
  const left = m?.end_date ? daysLeft(m.end_date) : null
  const late = !!m && isUnpaid({ status: m.status, days_left: left })
  const photos = usePhotoUrls(gymId, [m?.photo_url])
  const photo = m?.photo_url ? photos.data?.[m.photo_url] : null
  const expiredLine = m?.end_date
    ? late
      ? t('checkin.lateSince', { date: formatDate(m.end_date, 'd MMM'), count: -(left ?? 0) })
      : t('checkin.expiredOn', { date: formatDate(m.end_date) })
    : t('checkin.noMembership')

  let Icon: LucideIcon
  let tone: string
  let title: string
  let lines: string[] = []
  switch (result.result) {
    case 'checked_in':
      Icon = result.warning ? CircleAlert : CircleCheck
      tone = result.warning ? 'text-warning' : 'text-success'
      title = t('checkin.checkedIn')
      if (result.checked_at) lines.push(formatTime(result.checked_at))
      if (result.warning === 'expired') lines.push(t('checkin.warnExpired'), expiredLine)
      if (result.warning === 'promised' && m?.pay_by)
        lines.push(
          t('checkin.notPaidYet'),
          t('members.payLater.promised', { date: formatDate(m.pay_by, 'd MMM') }),
        )
      if (result.warning === 'frozen') lines.push(t('checkin.warnFrozen'))
      break
    case 'already':
      Icon = Clock3
      tone = 'text-info'
      title = t('checkin.already')
      if (result.checked_at)
        lines = [t('checkin.alreadyAt', { time: formatTime(result.checked_at) })]
      break
    case 'expired':
      Icon = CircleX
      tone = 'text-danger'
      title = t(late ? 'checkin.feeNotPaid' : 'checkin.expired')
      lines = [expiredLine]
      if (m?.pay_by)
        lines.push(t('members.payLater.missed', { date: formatDate(m.pay_by, 'd MMM') }))
      break
    case 'frozen':
      Icon = Snowflake
      tone = 'text-info'
      title = t('checkin.frozen')
      lines = [t('checkin.frozenBody')]
      break
    default:
      Icon = CircleX
      tone = 'text-danger'
      title = t('checkin.notFound')
      lines = [t('checkin.notFoundBody')]
  }

  const blocked = result.result === 'expired' || result.result === 'frozen'

  return (
    <div
      role="alert"
      className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-5 bg-bg/97 p-6 text-center backdrop-blur-sm"
    >
      <Icon size={84} strokeWidth={1.75} className={tone} aria-hidden="true" />
      <p className={cn('font-display text-display-lg', tone)}>{title}</p>
      {m && (
        <div className="flex flex-col items-center gap-3">
          <Avatar name={m.full_name} src={photo} size={88} />
          <p dir="auto" className="font-display text-h1">
            {m.full_name}
          </p>
          {m.plan_name && <p className="text-body text-ink-3">{m.plan_name}</p>}
        </div>
      )}
      <div className="flex flex-col items-center gap-1">
        {lines.map((line) => (
          <p key={line} className="text-title text-ink-2">
            {line}
          </p>
        ))}
        {result.result === 'checked_in' && !!result.streak && result.streak > 1 && (
          <p className="mt-1 inline-flex items-center gap-1.5 text-title font-semibold text-warning">
            <Flame size={18} aria-hidden="true" />
            {t('checkin.streak', { count: result.streak })}
          </p>
        )}
        {result.offline && result.result === 'checked_in' && (
          <p className="mt-1 inline-flex items-center gap-1.5 text-caption font-semibold text-warning">
            <CloudOff size={14} aria-hidden="true" />
            {t('checkin.savedOffline')}
          </p>
        )}
      </div>

      <div className="flex w-full max-w-sm flex-col gap-3">
        {result.result === 'expired' && m && (
          <Button size="lg" block onClick={onCollect}>
            {t('checkin.collect')}
          </Button>
        )}
        {result.result === 'expired' && m && canPromise && (
          <Button variant="secondary" size="lg" block onClick={() => setPromising(true)}>
            <CalendarCheck size={18} aria-hidden="true" />
            {t('members.payLater.title')}
          </Button>
        )}
        {blocked && (
          <Button variant="secondary" size="lg" block disabled={pending} onClick={onLetIn}>
            {t('checkin.letIn')}
          </Button>
        )}
        <Button variant={blocked ? 'ghost' : 'secondary'} size="lg" block onClick={onNext}>
          {t('checkin.next')}
        </Button>
      </div>
      {promising && m && (
        <PayBySheet
          gymId={gymId}
          member={m}
          saveLabel={t('members.payLater.saveAndCheckIn')}
          onClose={() => setPromising(false)}
          onSaved={onPromised}
        />
      )}
    </div>
  )
}
