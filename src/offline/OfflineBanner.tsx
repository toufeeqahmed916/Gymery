import { CircleAlert, CloudOff, RefreshCw, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Sheet } from '@/components/ui/dialog'
import { cn } from '@/lib/cn'
import { formatDate } from '@/lib/format'
import { removeQueued, retryQueued, syncQueue, useOnline, useQueuedItems } from './queue'

/**
 * "Offline — 3 items will sync" (§12). Shows when the phone is offline, when items
 * are still waiting, or when the server refused some (with a list to retry / remove).
 */
export function OfflineBanner({ gymId, className }: { gymId: string; className?: string }) {
  const { t } = useTranslation()
  const online = useOnline()
  const items = useQueuedItems(gymId)
  const [open, setOpen] = useState(false)
  const [syncing, setSyncing] = useState(false)

  const waiting = items.filter((i) => !i.error).length
  const failed = items.filter((i) => i.error).length
  if (online && items.length === 0) return null

  const syncNow = async () => {
    setSyncing(true)
    try {
      const n = await syncQueue(gymId)
      if (n > 0) toast.success(t('offline.synced', { count: n }))
    } finally {
      setSyncing(false)
    }
  }

  let text: string
  if (!online) text = waiting ? t('offline.banner', { count: waiting }) : t('offline.bannerNoItems')
  else if (failed) text = t('offline.failed', { count: failed })
  else text = t('offline.waiting', { count: waiting })

  const bad = online && failed > 0

  return (
    <>
      <output
        className={cn(
          'flex items-center gap-3 rounded-card bg-surface px-4 py-3 shadow-card',
          className,
        )}
      >
        {bad ? (
          <CircleAlert size={18} className="shrink-0 text-danger" aria-hidden="true" />
        ) : (
          <CloudOff size={18} className="shrink-0 text-warning" aria-hidden="true" />
        )}
        <p
          className={cn(
            'min-w-0 flex-1 text-body font-medium',
            bad ? 'text-danger' : 'text-warning',
          )}
        >
          {text}
        </p>
        {items.length > 0 && (
          <Button variant="ghost" size="sm" onClick={() => setOpen(true)}>
            {t('offline.view')}
          </Button>
        )}
        {online && waiting > 0 && (
          <Button variant="secondary" size="sm" onClick={() => void syncNow()} disabled={syncing}>
            <RefreshCw size={14} className={cn(syncing && 'animate-spin')} aria-hidden="true" />
            {t('offline.syncNow')}
          </Button>
        )}
      </output>

      <Sheet open={open} onClose={() => setOpen(false)} title={t('offline.listTitle')}>
        <p className="text-body text-ink-2">{t('offline.listBody')}</p>
        <ul className="flex flex-col divide-y divide-border">
          {items.map((item) => (
            <li key={item.id} className="flex items-center gap-3 py-3">
              <div className="min-w-0 flex-1">
                <p dir="auto" className="truncate text-title text-ink">
                  {item.label || t(`offline.kind.${item.kind}`)}
                </p>
                <p className="text-caption text-ink-3">
                  {t(`offline.kind.${item.kind}`)} ·{' '}
                  {formatDate(new Date(item.createdAt), 'd MMM, h:mm a')}
                </p>
                <p
                  className={cn(
                    'mt-0.5 flex items-center gap-1 text-caption font-medium',
                    item.error ? 'text-danger' : 'text-warning',
                  )}
                >
                  {item.error ? (
                    <CircleAlert size={13} aria-hidden="true" />
                  ) : (
                    <CloudOff size={13} aria-hidden="true" />
                  )}
                  {item.error ?? t('offline.pending')}
                </p>
              </div>
              {item.error && online && (
                <Button
                  variant="secondary"
                  size="icon"
                  aria-label={t('common.retry')}
                  onClick={() => void retryQueued(item.id, gymId)}
                >
                  <RefreshCw size={16} aria-hidden="true" />
                </Button>
              )}
              <Button
                variant="secondary"
                size="icon"
                aria-label={t('offline.remove')}
                onClick={() => {
                  if (window.confirm(t('offline.removeConfirm'))) void removeQueued(item.id)
                }}
              >
                <Trash2 size={16} className="text-danger" aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ul>
      </Sheet>
    </>
  )
}
