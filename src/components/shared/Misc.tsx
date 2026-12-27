import { MessageCircle, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/cn'
import { openWhatsApp } from '@/lib/whatsapp'

/** Green 3D WhatsApp button; opens a wa.me link. */
export function WhatsAppButton({
  phone,
  text,
  label,
  round = false,
  block,
  onSent,
  className,
}: {
  phone: string
  text: string
  label?: string
  round?: boolean
  block?: boolean
  /** Called after the link opens (e.g. mark queue item as sent) */
  onSent?: () => void
  className?: string
}) {
  const { t } = useTranslation()
  const send = () => {
    openWhatsApp(phone, text)
    onSent?.()
  }
  if (round) {
    return (
      <Button
        variant="whatsapp"
        size="icon"
        onClick={send}
        aria-label={label ?? t('common.whatsapp')}
        className={className}
      >
        <MessageCircle size={20} aria-hidden="true" />
      </Button>
    )
  }
  return (
    <Button variant="whatsapp" size="md" block={block} onClick={send} className={className}>
      <MessageCircle size={18} aria-hidden="true" />
      {label ?? t('common.whatsapp')}
    </Button>
  )
}

/** Soft shapes illustration + one sentence + one action. */
export function EmptyState({
  icon: Icon,
  title,
  body,
  action,
  className,
}: {
  icon: LucideIcon
  title: string
  body?: string
  action?: ReactNode
  className?: string
}) {
  return (
    <div className={cn('flex flex-col items-center gap-3 px-6 py-8 text-center', className)}>
      <div className="relative mb-2 size-28" aria-hidden="true">
        <span className="absolute inset-0 rounded-full bg-brand-50 dark:bg-primary-soft" />
        <span className="absolute -end-1 top-2 size-8 rounded-full bg-brand-100 dark:bg-brand-900/50" />
        <span className="absolute start-0 bottom-3 size-5 rounded-full bg-brand-200/70 dark:bg-brand-700/40" />
        <span className="btn-3d-primary absolute inset-0 m-auto grid size-14 place-items-center rounded-[18px] text-white">
          <Icon size={26} strokeWidth={2} />
        </span>
      </div>
      <p className="text-title text-ink">{title}</p>
      {body && <p className="max-w-64 text-body text-ink-3">{body}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  )
}
