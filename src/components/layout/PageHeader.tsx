import { ArrowLeft } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/cn'

/** Screen title row: optional back button, h1 + subtitle, action slot. */
export function PageHeader({
  title,
  subtitle,
  onBack,
  action,
  className,
}: {
  title: string
  subtitle?: string
  onBack?: () => void
  action?: ReactNode
  className?: string
}) {
  const { t } = useTranslation()
  return (
    <header className={cn('flex items-center gap-3', className)}>
      {onBack && (
        <button
          type="button"
          onClick={onBack}
          aria-label={t('common.back')}
          className="btn-3d btn-3d-secondary grid size-11 shrink-0 place-items-center rounded-full"
        >
          <ArrowLeft size={20} className="rtl:rotate-180" />
        </button>
      )}
      <div className="min-w-0 flex-1">
        <h1 dir="auto" className="line-clamp-2 font-display text-h1 break-words text-ink">
          {title}
        </h1>
        {subtitle && (
          <p dir="auto" className="truncate text-caption text-ink-3">
            {subtitle}
          </p>
        )}
      </div>
      {action}
    </header>
  )
}
