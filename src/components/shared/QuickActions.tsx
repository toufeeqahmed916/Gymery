import type { LucideIcon } from 'lucide-react'
import { cn } from '@/lib/cn'

export type QuickAction = { key: string; label: string; icon: LucideIcon; onClick?: () => void }

/** Row of 4 round 3D icon buttons with labels (Add member · Collect fee · Check-in · Reminders). */
export function QuickActions({
  actions,
  className,
}: {
  actions: QuickAction[]
  className?: string
}) {
  return (
    <div className={cn('grid grid-cols-4 gap-2', className)}>
      {actions.map(({ key, label, icon: Icon, onClick }, i) => (
        <button
          key={key}
          type="button"
          onClick={onClick}
          className="group flex flex-col items-center gap-2 text-center"
        >
          <span
            className={cn(
              'btn-3d grid size-14 place-items-center rounded-full',
              i === 0 ? 'btn-3d-primary' : 'btn-3d-secondary text-brand-900 dark:text-brand-200',
            )}
          >
            <Icon size={22} strokeWidth={2} aria-hidden="true" />
          </span>
          <span className="text-caption text-ink-2">{label}</span>
        </button>
      ))}
    </div>
  )
}
