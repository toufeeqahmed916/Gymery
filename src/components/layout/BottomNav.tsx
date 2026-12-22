import { Plus, type LucideIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/cn'

export type NavItem<T extends string> = { value: T; label: string; icon: LucideIcon }

/**
 * Floating pill nav: 2 items · raised 3D "+" FAB · 2 items.
 * Light: white pill, active = plum icon + label. Dark: active = plum pill.
 * `floating` pins it to the bottom of the viewport (app shell).
 */
export function BottomNav<T extends string>({
  items,
  value,
  onChange,
  onAdd,
  floating = true,
  className,
}: {
  items: [NavItem<T>, NavItem<T>, NavItem<T>, NavItem<T>]
  value: T
  onChange: (value: T) => void
  onAdd: () => void
  floating?: boolean
  className?: string
}) {
  const { t } = useTranslation()
  const left = items.slice(0, 2)
  const right = items.slice(2)

  const renderItem = ({ value: v, label, icon: Icon }: NavItem<T>) => {
    const active = v === value
    return (
      <button
        key={v}
        type="button"
        aria-current={active ? 'page' : undefined}
        onClick={() => onChange(v)}
        className={cn(
          'flex min-h-12 min-w-14 flex-col items-center justify-center gap-0.5 rounded-full px-2 transition-colors',
          active ? 'text-brand-900 dark:bg-primary dark:text-white' : 'text-ink-3 hover:text-ink-2',
        )}
      >
        <Icon size={22} strokeWidth={active ? 2.25 : 1.9} aria-hidden="true" />
        <span className={cn('text-[11px] leading-3', active ? 'font-bold' : 'font-medium')}>
          {label}
        </span>
      </button>
    )
  }

  return (
    <nav
      aria-label={t('nav.main')}
      className={cn(
        floating && 'fixed inset-x-0 bottom-0 z-40 px-4 pb-[max(env(safe-area-inset-bottom),12px)]',
        className,
      )}
    >
      <div className="mx-auto flex h-[68px] max-w-md items-center justify-between rounded-full bg-surface px-3 shadow-nav dark:bg-[#120b14] dark:ring-1 dark:ring-border">
        <div className="flex flex-1 justify-around">{left.map(renderItem)}</div>
        <button
          type="button"
          onClick={onAdd}
          aria-label={t('nav.add')}
          className="btn-3d btn-3d-primary -mt-9 grid size-[60px] place-items-center rounded-full ring-[5px] ring-bg"
        >
          <Plus size={26} strokeWidth={2.5} aria-hidden="true" />
        </button>
        <div className="flex flex-1 justify-around">{right.map(renderItem)}</div>
      </div>
    </nav>
  )
}
