import type { LucideIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Logo } from '@/components/brand/Logo'
import { cn } from '@/lib/cn'

export type SidebarItem<T extends string> = { value: T; label: string; icon: LucideIcon }

/** Desktop (≥1024px) left navigation. Active item = soft plum well + plum icon. */
export function Sidebar<T extends string>({
  items,
  value,
  onChange,
  footer,
  className,
}: {
  items: SidebarItem<T>[]
  value: T
  onChange: (value: T) => void
  footer?: React.ReactNode
  className?: string
}) {
  const { t } = useTranslation()
  return (
    <aside
      className={cn('flex w-64 flex-col gap-6 border-e border-border bg-surface p-5', className)}
    >
      <Logo />
      <nav aria-label={t('nav.main')} className="flex flex-col gap-1">
        {items.map(({ value: v, label, icon: Icon }) => {
          const active = v === value
          return (
            <button
              key={v}
              type="button"
              aria-current={active ? 'page' : undefined}
              onClick={() => onChange(v)}
              className={cn(
                'flex min-h-11 items-center gap-3 rounded-control px-3 text-body font-semibold transition-colors',
                active
                  ? 'bg-primary-soft text-brand-900 dark:text-brand-100'
                  : 'text-ink-2 hover:bg-surface-2',
              )}
            >
              <Icon size={20} strokeWidth={active ? 2.25 : 1.9} aria-hidden="true" />
              {label}
            </button>
          )
        })}
      </nav>
      {footer && <div className="mt-auto">{footer}</div>}
    </aside>
  )
}
