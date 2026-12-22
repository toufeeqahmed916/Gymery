import { addDays, format, parseISO } from 'date-fns'
import { ChevronLeft, ChevronRight, ScanLine, UsersRound } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis } from 'recharts'
import { PageHeader } from '@/components/layout/PageHeader'
import { EmptyState } from '@/components/shared/Misc'
import { MemberRow } from '@/components/shared/Rows'
import { Button } from '@/components/ui/button'
import { Card, SectionHeader } from '@/components/ui/card'
import { Field } from '@/components/ui/input'
import { useOwnerGym } from '@/features/app/owner'
import { useMembers, usePhotoUrls } from '@/features/members/api'
import { formatDate, formatTime, todayPK } from '@/lib/format'
import { useDayCheckins, usePeakHours } from './api'

const shiftDay = (date: string, by: number) => format(addDays(parseISO(date), by), 'yyyy-MM-dd')

/** Attendance (§7.2.9): a day's check-ins (today refreshes live) and busy hours. */
export default function AttendancePage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { gym, readOnly } = useOwnerGym()
  const today = todayPK()
  const [date, setDate] = useState(today)
  const day = useDayCheckins(gym.id, date)
  const members = useMembers(gym.id)
  const peak = usePeakHours(gym.id)

  const byId = useMemo(() => new Map((members.data ?? []).map((m) => [m.id, m])), [members.data])
  const rows = day.data ?? []
  const photos = usePhotoUrls(
    gym.id,
    rows.map((c) => byId.get(c.member_id)?.photo_url),
  )

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-5">
      <PageHeader
        title={t('attendance.title')}
        onBack={() => void navigate('/app/more')}
        action={
          !readOnly && (
            <Button
              size="md"
              aria-label={t('attendance.openScanner')}
              onClick={() => void navigate('/app/checkin')}
              className="max-sm:size-11 max-sm:rounded-full max-sm:px-0"
            >
              <ScanLine size={18} aria-hidden="true" />
              <span className="max-sm:hidden">{t('attendance.openScanner')}</span>
            </Button>
          )
        }
      />

      <Card className="flex flex-col gap-4">
        <div className="flex items-end gap-2">
          <Button
            variant="secondary"
            size="icon"
            aria-label={t('attendance.prevDay')}
            onClick={() => setDate(shiftDay(date, -1))}
          >
            <ChevronLeft size={18} className="rtl:rotate-180" aria-hidden="true" />
          </Button>
          <Field
            label={t('attendance.date')}
            type="date"
            max={today}
            value={date}
            onChange={(e) => e.target.value && setDate(e.target.value)}
            className="flex-1"
          />
          <Button
            variant="secondary"
            size="icon"
            aria-label={t('attendance.nextDay')}
            disabled={date >= today}
            onClick={() => setDate(shiftDay(date, 1))}
          >
            <ChevronRight size={18} className="rtl:rotate-180" aria-hidden="true" />
          </Button>
        </div>
        <div>
          <p className="font-display text-display-lg text-ink num">
            {day.isPending ? '—' : t('attendance.count', { count: rows.length })}
          </p>
          <p className="text-caption text-ink-3">
            {date === today
              ? `${t('attendance.today')} · ${t('attendance.live')}`
              : formatDate(date, 'EEEE, d MMM yyyy')}
          </p>
        </div>

        {!day.isPending && rows.length === 0 ? (
          <EmptyState icon={UsersRound} title={t('attendance.empty')} className="py-4" />
        ) : (
          <ul className="flex flex-col divide-y divide-border">
            {rows.map((c) => {
              const m = byId.get(c.member_id)
              return (
                <li key={c.id}>
                  <MemberRow
                    name={m?.full_name ?? t('attendance.removedMember')}
                    photoUrl={m?.photo_url ? photos.data?.[m.photo_url] : null}
                    subline={[m?.member_code, t(`attendance.source.${c.source}`)]
                      .filter(Boolean)
                      .join(' · ')}
                    onClick={m ? () => void navigate(`/app/members/${m.id}`) : undefined}
                    trailing={
                      <span className="text-body font-semibold text-ink num">
                        {formatTime(c.checked_at)}
                      </span>
                    }
                  />
                </li>
              )
            })}
          </ul>
        )}
      </Card>

      <PeakHours hours={peak.data} />
    </div>
  )
}

function PeakHours({ hours }: { hours: number[] | undefined }) {
  const { t } = useTranslation()
  const data = useMemo(() => {
    if (!hours) return []
    const used = hours.flatMap((n, h) => (n > 0 ? [h] : []))
    // Always show 5 AM–11 PM, widened if check-ins happen outside it.
    const from = Math.min(5, ...used)
    const to = Math.max(23, ...used)
    return hours
      .slice(from, to + 1)
      .map((count, i) => ({ hour: from + i, label: hourLabel(from + i), count }))
  }, [hours])
  const total = hours?.reduce((a, b) => a + b, 0) ?? 0
  const max = Math.max(0, ...data.map((d) => d.count))

  return (
    <Card className="flex flex-col gap-4">
      <div>
        <SectionHeader title={t('attendance.peakTitle')} />
        <p className="text-caption text-ink-3">{t('attendance.peakBody')}</p>
      </div>
      {hours && total === 0 ? (
        <p className="py-6 text-center text-body text-ink-3">{t('attendance.peakEmpty')}</p>
      ) : (
        <figure dir="ltr" aria-label={t('attendance.peakTitle')} className="h-44 w-full num">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 8, right: 4, left: 4, bottom: 0 }}>
              <XAxis
                dataKey="label"
                axisLine={false}
                tickLine={false}
                interval={2}
                tick={{ fill: 'var(--ink-3)', fontSize: 11 }}
                tickMargin={6}
              />
              <Tooltip
                cursor={{ fill: 'var(--surface-2)' }}
                content={({ active, payload }) => {
                  const p = payload?.[0]?.payload as { label: string; count: number } | undefined
                  if (!active || !p) return null
                  return (
                    <div className="rounded-full bg-ink px-3 py-1 text-caption font-semibold text-surface">
                      {p.label} · {t('attendance.peakTooltip', { count: p.count })}
                    </div>
                  )
                }}
              />
              <Bar
                dataKey="count"
                radius={[6, 6, 6, 6]}
                shape={(props: unknown) => {
                  const { x, y, width, height, payload } = props as {
                    x: number
                    y: number
                    width: number
                    height: number
                    payload: { count: number }
                  }
                  const busiest = max > 0 && payload.count === max
                  return (
                    <rect
                      x={x + width * 0.15}
                      y={y}
                      width={width * 0.7}
                      height={Math.max(height, 0)}
                      rx={5}
                      fill="var(--accent)"
                      fillOpacity={busiest ? 1 : 0.35}
                    />
                  )
                }}
              />
            </BarChart>
          </ResponsiveContainer>
        </figure>
      )}
    </Card>
  )
}

function hourLabel(h: number) {
  const suffix = h < 12 ? 'a' : 'p'
  const n = h % 12 === 0 ? 12 : h % 12
  return `${n}${suffix}`
}
