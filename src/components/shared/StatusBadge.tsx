import {
  CircleAlert,
  CircleCheck,
  CircleDashed,
  Clock3,
  MoonStar,
  ScanLine,
  Snowflake,
  Ticket,
  type LucideIcon,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/cn'

export type Status =
  | 'active'
  | 'expiring'
  | 'expired'
  /** Plan ended recently and the next fee has not come in */
  | 'unpaid'
  | 'frozen'
  | 'paid'
  | 'partial'
  | 'pending'
  | 'overdue'
  | 'checkedIn'
  | 'trial'
  | 'inactive'

type Tone = 'success' | 'warning' | 'danger' | 'info' | 'neutral'

const config: Record<Status, { tone: Tone; icon: LucideIcon }> = {
  active: { tone: 'success', icon: CircleCheck },
  paid: { tone: 'success', icon: CircleCheck },
  checkedIn: { tone: 'success', icon: ScanLine },
  expiring: { tone: 'warning', icon: Clock3 },
  partial: { tone: 'warning', icon: CircleDashed },
  pending: { tone: 'neutral', icon: Clock3 },
  expired: { tone: 'danger', icon: CircleAlert },
  unpaid: { tone: 'danger', icon: CircleAlert },
  overdue: { tone: 'danger', icon: CircleAlert },
  inactive: { tone: 'danger', icon: MoonStar },
  frozen: { tone: 'info', icon: Snowflake },
  trial: { tone: 'info', icon: Ticket },
}

const toneClass: Record<Tone, string> = {
  success: 'text-success',
  warning: 'text-warning',
  danger: 'text-danger',
  info: 'text-info',
  neutral: 'text-ink-3',
}

/**
 * Status as icon + text in a calm tone. No pill, no dot — never colour alone.
 * Pass `label` to override the text (e.g. "3 days left").
 */
export function StatusBadge({
  status,
  label,
  className,
}: {
  status: Status
  label?: string
  className?: string
}) {
  const { t } = useTranslation()
  const { tone, icon: Icon } = config[status]
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 text-caption font-semibold whitespace-nowrap',
        toneClass[tone],
        className,
      )}
    >
      <Icon size={14} strokeWidth={2.25} aria-hidden="true" />
      {label ?? t(`status.${status}`)}
    </span>
  )
}
