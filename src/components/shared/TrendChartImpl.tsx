import { useId } from 'react'
import { Area, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { formatRs } from '@/lib/format'

export type TrendPoint = { label: string; current: number | null; previous?: number | null }

/**
 * Smooth plum area for this period + dashed line for last period, value pill
 * on the active point. Charts always render LTR.
 */
export function TrendChartImpl({
  data,
  height = 160,
  showPrevious = true,
  ariaLabel,
  formatValue = formatRs,
  domain = ['dataMin - 1000', 'dataMax + 2000'],
}: {
  data: TrendPoint[]
  height?: number
  showPrevious?: boolean
  ariaLabel: string
  /** Value pill text; defaults to rupees. */
  formatValue?: (v: number) => string
  domain?: [string | number, string | number]
}) {
  const gradientId = useId().replace(/:/g, '')
  return (
    <figure dir="ltr" aria-label={ariaLabel} style={{ height }} className="w-full num">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 30, right: 14, left: 14, bottom: 0 }}>
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--accent)" stopOpacity={0.28} />
              <stop offset="100%" stopColor="var(--accent)" stopOpacity={0} />
            </linearGradient>
          </defs>
          <XAxis
            dataKey="label"
            axisLine={false}
            tickLine={false}
            tick={{ fill: 'var(--ink-3)', fontSize: 11 }}
            interval="preserveStartEnd"
            tickMargin={8}
          />
          <YAxis hide domain={domain} />
          <Tooltip
            cursor={{ stroke: 'var(--accent)', strokeOpacity: 0.25, strokeWidth: 24 }}
            content={({ active, payload }) => {
              const v = payload?.find((p) => p.dataKey === 'current')?.value
              if (!active || typeof v !== 'number') return null
              return (
                <span className="rounded-full bg-primary px-2.5 py-1 text-caption font-semibold text-white shadow-[0_3px_0_var(--primary-edge)]">
                  {formatValue(v)}
                </span>
              )
            }}
          />
          {showPrevious && (
            <Line
              type="monotone"
              dataKey="previous"
              stroke="var(--ink-3)"
              strokeOpacity={0.6}
              strokeWidth={1.5}
              strokeDasharray="4 4"
              dot={false}
              activeDot={false}
              isAnimationActive={false}
            />
          )}
          <Area
            type="monotone"
            dataKey="current"
            stroke="var(--accent)"
            strokeWidth={2.5}
            fill={`url(#${gradientId})`}
            dot={false}
            activeDot={{ r: 5, fill: 'var(--surface)', stroke: 'var(--accent)', strokeWidth: 2.5 }}
            connectNulls={false}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </figure>
  )
}
