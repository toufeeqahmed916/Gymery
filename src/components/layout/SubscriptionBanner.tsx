import { CircleAlert, Clock3, Eye, MessageCircle } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { gymAccess } from '@/features/auth/access'
import type { Gym } from '@/features/auth/session'
import { cn } from '@/lib/cn'
import { SALES_WHATSAPP } from '@/lib/env'
import { formatDate } from '@/lib/format'
import { openWhatsApp } from '@/lib/whatsapp'

/**
 * Owner app banner (§2, §8): read-only / suspended, or the subscription ends
 * within 7 days. Offers "Contact Gymery" on WhatsApp. Renders nothing otherwise.
 */
export function SubscriptionBanner({
  gym,
  className,
}: {
  gym: Pick<Gym, 'name' | 'status' | 'subscription_end' | 'is_demo'>
  className?: string
}) {
  const { t } = useTranslation()
  const access = gymAccess(gym)
  const date = formatDate(gym.subscription_end)

  let text: string | null = null
  if (access.kind === 'suspended') text = t('subscription.suspended')
  else if (access.kind === 'demo') text = t('subscription.demo')
  else if (access.kind === 'read_only') text = t('subscription.readOnly', { date })
  else if (access.daysToEnd === 0) text = t('subscription.endsToday')
  else if (access.daysToEnd <= 7)
    text = t('subscription.endsSoon', { count: access.daysToEnd, date })
  if (!text) return null

  const demo = access.kind === 'demo'
  const blocked = access.kind !== 'active' && !demo
  const Icon = demo ? Eye : blocked ? CircleAlert : Clock3

  return (
    <div
      role={blocked ? 'alert' : 'status'}
      className={cn(
        'flex flex-col gap-3 rounded-card bg-surface p-4 shadow-card sm:flex-row sm:items-center',
        className,
      )}
    >
      <p
        className={cn(
          'flex flex-1 items-start gap-2 text-body font-medium',
          demo ? 'text-ink-2' : blocked ? 'text-danger' : 'text-warning',
        )}
      >
        <Icon size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
        {text}
      </p>
      {SALES_WHATSAPP && (
        <button
          type="button"
          onClick={() =>
            openWhatsApp(
              SALES_WHATSAPP,
              demo
                ? t('getAccess.waMessage')
                : t('subscription.waMessage', {
                    gym: gym.name,
                    interpolation: { escapeValue: false },
                  }),
            )
          }
          className="btn-3d btn-3d-whatsapp inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-control px-4 text-body font-semibold"
        >
          <MessageCircle size={18} aria-hidden="true" />
          {demo ? t('getAccess.cta') : t('subscription.contact')}
        </button>
      )}
    </div>
  )
}
