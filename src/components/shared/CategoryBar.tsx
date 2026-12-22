import type { LucideIcon } from 'lucide-react'
import { motion } from 'framer-motion'
import { formatRs } from '@/lib/format'
import { IconChip } from './Avatar'

/** Row: coloured icon chip + label + thin bar + amount (ref 1 "Category breakdown"). */
export function CategoryBar({
  icon,
  color,
  label,
  amount,
  share,
}: {
  icon: LucideIcon
  color: string
  label: string
  amount: number
  /** 0–1 share of the largest/total */
  share: number
}) {
  return (
    <div className="flex items-center gap-3">
      <IconChip icon={icon} color={color} size={34} />
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <div className="flex items-baseline justify-between gap-2">
          <span className="truncate text-body font-medium text-ink">{label}</span>
          <span className="text-body font-semibold text-ink num">{formatRs(amount)}</span>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-surface-2" dir="ltr">
          <motion.div
            className="h-full rounded-full"
            style={{ backgroundColor: color }}
            initial={{ width: 0 }}
            whileInView={{ width: `${Math.min(share, 1) * 100}%` }}
            viewport={{ once: true }}
            transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
          />
        </div>
      </div>
    </div>
  )
}
