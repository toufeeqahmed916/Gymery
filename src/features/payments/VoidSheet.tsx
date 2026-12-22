import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Sheet } from '@/components/ui/dialog'
import { Field } from '@/components/ui/input'
import { useOwnerGym } from '@/features/app/owner'
import { FormError } from '@/features/auth/AuthShell'
import { errorMessage } from '@/lib/errors'
import { formatRs } from '@/lib/format'
import { useVoidPayment, type Payment, type PaymentResult } from './api'

/**
 * §8: payments are voided, never deleted. A reason is required; the receipt
 * number is never reused and the amount goes back onto the member's dues.
 */
export function VoidSheet({
  open,
  payment,
  onClose,
  onVoided,
}: {
  open: boolean
  payment: Payment
  onClose: () => void
  onVoided: (r: PaymentResult) => void
}) {
  const { t } = useTranslation()
  const { gym, settings } = useOwnerGym()
  const voidPayment = useVoidPayment(gym.id)
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)

  const submit = () => {
    if (!reason.trim()) {
      setError(t('payments.voidReasonRequired'))
      return
    }
    setError(null)
    voidPayment.mutate(
      { paymentId: payment.id, memberId: payment.member_id, reason: reason.trim() },
      {
        onSuccess: (r) => {
          toast.success(t('payments.voidedToast'))
          setReason('')
          onVoided(r)
        },
        onError: (err) => setError(errorMessage(err)),
      },
    )
  }

  return (
    <Sheet open={open} onClose={onClose} title={t('payments.voidTitle')}>
      <p className="text-body text-ink-2">
        {t('payments.voidBody', {
          receipt: payment.receipt_no,
          amount: formatRs(payment.amount, settings.digit_grouping),
        })}
      </p>
      <Field
        label={t('payments.voidReason')}
        placeholder={t('payments.voidReasonPlaceholder')}
        value={reason}
        maxLength={200}
        onChange={(e) => setReason(e.target.value)}
      />
      <FormError message={error} />
      <div className="grid grid-cols-2 gap-3">
        <Button variant="secondary" size="lg" onClick={onClose}>
          {t('common.cancel')}
        </Button>
        <button
          type="button"
          disabled={voidPayment.isPending}
          onClick={submit}
          className="btn-3d btn-3d-danger h-[52px] rounded-control text-title font-semibold"
        >
          {t('payments.void')}
        </button>
      </div>
    </Sheet>
  )
}
