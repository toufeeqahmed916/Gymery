import { motion } from 'framer-motion'
import { cn } from '@/lib/cn'
import { formatNumber } from '@/lib/format'

export type RingSegment = { label: string; value: number; color: string }

/**
 * Concentric rings (ref 2): one ring per segment, arc length = share of total,
 * total in the centre. Legend uses colour swatch + text + number.
 */
export function RingChart({
  segments,
  centerLabel,
  size = 200,
  className,
}: {
  segments: RingSegment[]
  centerLabel: string
  size?: number
  className?: string
}) {
  const total = segments.reduce((s, x) => s + x.value, 0)
  const stroke = 11
  const gap = 6
  const c = size / 2

  return (
    <div className={cn('flex flex-col items-center gap-4', className)}>
      <div className="relative" style={{ width: size, height: size }} dir="ltr">
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
          {segments.map((seg, i) => {
            const r = c - stroke / 2 - i * (stroke + gap)
            const circ = 2 * Math.PI * r
            const share = total ? seg.value / total : 0
            return (
              <g key={seg.label} transform={`rotate(-90 ${c} ${c})`}>
                <circle
                  cx={c}
                  cy={c}
                  r={r}
                  fill="none"
                  stroke="var(--surface-2)"
                  strokeWidth={stroke}
                />
                <motion.circle
                  cx={c}
                  cy={c}
                  r={r}
                  fill="none"
                  stroke={seg.color}
                  strokeWidth={stroke}
                  strokeLinecap="round"
                  strokeDasharray={circ}
                  initial={{ strokeDashoffset: circ }}
                  whileInView={{ strokeDashoffset: circ * (1 - Math.max(share, 0.02)) }}
                  viewport={{ once: true }}
                  transition={{ duration: 0.9, delay: i * 0.08, ease: [0.22, 1, 0.36, 1] }}
                />
              </g>
            )
          })}
        </svg>
        <div className="absolute inset-0 grid place-items-center text-center">
          <div>
            <p className="font-brand text-h1 font-bold text-ink num">{formatNumber(total)}</p>
            <p className="text-caption text-ink-3">{centerLabel}</p>
          </div>
        </div>
      </div>
      <ul className="grid w-full grid-cols-2 gap-x-4 gap-y-2">
        {segments.map((seg) => (
          <li key={seg.label} className="flex items-center gap-2 text-body">
            <span
              className="size-2.5 shrink-0 rounded-[3px]"
              style={{ backgroundColor: seg.color }}
              aria-hidden="true"
            />
            <span className="flex-1 truncate text-ink-2">{seg.label}</span>
            <span className="font-semibold text-ink num">{seg.value}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Single progress ring with content in the centre (days left, sessions …). */
export function ProgressRing({
  value,
  size = 64,
  stroke = 6,
  color = 'var(--accent)',
  trackColor = 'var(--surface-2)',
  children,
  className,
}: {
  value: number
  size?: number
  stroke?: number
  color?: string
  trackColor?: string
  children?: React.ReactNode
  className?: string
}) {
  const r = (size - stroke) / 2
  const circ = 2 * Math.PI * r
  return (
    <div
      className={cn('relative shrink-0', className)}
      style={{ width: size, height: size }}
      dir="ltr"
    >
      <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={trackColor}
          strokeWidth={stroke}
        />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circ}
          initial={{ strokeDashoffset: circ }}
          animate={{ strokeDashoffset: circ * (1 - Math.min(Math.max(value, 0), 1)) }}
          transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center">{children}</div>
    </div>
  )
}
