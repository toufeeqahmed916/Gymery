import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Image as ImageIcon } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { Sheet } from '@/components/ui/dialog'
import { gymKeys, useOwnerGym } from '@/features/app/owner'
import { FormError } from '@/features/auth/AuthShell'
import { errorMessage } from '@/lib/errors'
import { formatDate } from '@/lib/format'
import { fetchPaymentResult, useProofUrl, type PaymentResult } from './api'
import { ReceiptSheet } from './ReceiptSheet'
import { VoidSheet } from './VoidSheet'

/**
 * Tap a payment (payments list, member profile): its receipt to re-share,
 * the screenshot, and Void with a reason.
 */
export function PaymentDetailSheet({
  paymentId,
  onClose,
}: {
  paymentId: string | null
  onClose: () => void
}) {
  const { t } = useTranslation()
  const { gym, readOnly } = useOwnerGym()
  const qc = useQueryClient()
  const key = [...gymKeys.all(gym.id), 'payment', paymentId ?? ''] as const
  const detail = useQuery({
    queryKey: key,
    enabled: !!paymentId,
    queryFn: () => fetchPaymentResult(paymentId as string),
  })
  const [voiding, setVoiding] = useState(false)

  if (!paymentId) return null
  if (detail.isPending || detail.isLoadingError) {
    return (
      <Sheet open onClose={onClose} title={t('payments.receipt.title')}>
        {detail.isLoadingError ? (
          <FormError message={errorMessage(detail.error)} />
        ) : (
          <p className="text-body text-ink-3">{t('common.loading')}</p>
        )}
      </Sheet>
    )
  }

  const r = detail.data
  return (
    <>
      <ReceiptSheet result={voiding ? null : r} onClose={onClose}>
        <Extras r={r} canVoid={!readOnly} onVoid={() => setVoiding(true)} />
      </ReceiptSheet>
      <VoidSheet
        open={voiding}
        payment={r.payment}
        onClose={() => setVoiding(false)}
        onVoided={(next) => {
          qc.setQueryData(key, { ...next, replayed: true })
          setVoiding(false)
        }}
      />
    </>
  )
}

function Extras({
  r,
  canVoid,
  onVoid,
}: {
  r: PaymentResult
  canVoid: boolean
  onVoid: () => void
}) {
  const { t } = useTranslation()
  const { gym } = useOwnerGym()
  const proof = useProofUrl(gym.id, r.payment.screenshot_url)
  const p = r.payment
  return (
    <div className="flex flex-col gap-3">
      {p.voided && (
        <p className="rounded-tile bg-surface-2 p-3 text-caption text-ink-2">
          {t('payments.voidedOn', {
            date: p.voided_at ? formatDate(p.voided_at) : '',
            reason: p.void_reason ?? '',
          })}
        </p>
      )}
      {p.screenshot_url &&
        (proof.data ? (
          <a
            href={proof.data}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-11 items-center gap-2 text-body font-semibold text-accent-strong"
          >
            <ImageIcon size={16} aria-hidden="true" />
            {t('payments.viewScreenshot')}
          </a>
        ) : (
          <p className="text-caption text-ink-3">{t('common.loading')}</p>
        ))}
      {canVoid && !p.voided && (
        <Button variant="ghost" size="md" onClick={onVoid} className="text-danger">
          {t('payments.void')}
        </Button>
      )}
    </div>
  )
}
