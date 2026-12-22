import { X } from 'lucide-react'
import { useEffect, useRef, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/cn'

/**
 * Native <dialog> as a bottom sheet on mobile, centred card on desktop.
 * Focus trap, Esc and backdrop come from the browser.
 */
export function Sheet({
  open,
  onClose,
  title,
  children,
  className,
}: {
  open: boolean
  onClose: () => void
  title: string
  children: ReactNode
  className?: string
}) {
  const { t } = useTranslation()
  const ref = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      aria-labelledby="sheet-title"
      className={cn(
        'm-0 mt-auto w-full max-w-none bg-transparent p-0 text-ink backdrop:bg-[#1D1020]/45 backdrop:backdrop-blur-[2px]',
        'sm:m-auto sm:max-w-md',
      )}
    >
      {open && (
        <div
          className={cn(
            'flex max-h-[90dvh] flex-col gap-4 overflow-y-auto rounded-t-hero bg-surface p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-card sm:rounded-hero',
            className,
          )}
        >
          <div className="flex items-start justify-between gap-3">
            <h2 id="sheet-title" className="font-display text-h2 text-ink">
              {title}
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label={t('common.close')}
              className="-me-2 -mt-1 grid size-11 shrink-0 place-items-center rounded-full text-ink-3 hover:bg-surface-2"
            >
              <X size={20} aria-hidden="true" />
            </button>
          </div>
          {children}
        </div>
      )}
    </dialog>
  )
}

/** Yes/No sheet for actions that change a gym (suspend, reset password …). */
export function ConfirmSheet({
  open,
  title,
  body,
  confirmLabel,
  danger,
  pending,
  onConfirm,
  onClose,
}: {
  open: boolean
  title: string
  body: string
  confirmLabel: string
  danger?: boolean
  pending?: boolean
  onConfirm: () => void
  onClose: () => void
}) {
  const { t } = useTranslation()
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      <p className="text-body text-ink-2">{body}</p>
      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={onClose}
          className="btn-3d btn-3d-secondary h-[52px] rounded-control text-title font-semibold"
        >
          {t('common.cancel')}
        </button>
        <button
          type="button"
          onClick={onConfirm}
          disabled={pending}
          className={cn(
            'btn-3d h-[52px] rounded-control text-title font-semibold',
            danger ? 'btn-3d-danger' : 'btn-3d-primary',
          )}
        >
          {confirmLabel}
        </button>
      </div>
    </Sheet>
  )
}
