import { CircleCheck, Download, Share2 } from 'lucide-react'
import { forwardRef, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { Avatar } from '@/components/shared/Avatar'
import { Button } from '@/components/ui/button'
import { Sheet } from '@/components/ui/dialog'
import { useOwnerGym } from '@/features/app/owner'
import { useTemplates } from '@/features/members/api'
import { formatDate, formatPhonePK, formatRs, formatTime } from '@/lib/format'
import type { PaymentResult } from './api'
import { receiptImage, receiptMessage, receiptPlan, saveReceipt, shareReceipt } from './receipt'

/**
 * The receipt picture (§6.6 white-label: the gym's name and logo, "Powered by
 * Gymery" in the footer). Fixed width so the PNG looks the same on every phone.
 */
export const ReceiptCard = forwardRef<HTMLDivElement, { r: PaymentResult }>(function ReceiptCard(
  { r },
  ref,
) {
  const { t } = useTranslation()
  const { gym, settings } = useOwnerGym()
  const grouping = settings.digit_grouping
  const plan = receiptPlan(r)
  const p = r.payment
  const rows: [string, string][] = [
    [t('payments.receipt.member'), `${r.member.full_name} · ${r.member.member_code}`],
    [t('payments.receipt.date'), `${formatDate(p.paid_at)} · ${formatTime(p.paid_at)}`],
    [t('payments.receipt.method'), t(`fee.methods.${p.method}`)],
  ]
  if (r.invoice?.description) rows.push([t('payments.receipt.for'), r.invoice.description])
  if (plan)
    rows.push([t('payments.receipt.validTill'), `${plan.plan} · ${formatDate(plan.endDate)}`])
  rows.push([t('payments.receipt.balance'), formatRs(r.member_balance, grouping)])
  if (p.note) rows.push([t('payments.receipt.note'), p.note])

  return (
    <div
      ref={ref}
      className="relative w-[320px] overflow-hidden rounded-[20px] border border-border bg-white p-5 text-[#1D1020]"
    >
      <div className="flex items-center gap-3">
        <Avatar name={gym.name} src={gym.logo_url} size={40} className="rounded-xl" />
        <div className="min-w-0 flex-1">
          <p dir="auto" className="truncate font-display text-title font-bold">
            {gym.name}
          </p>
          {gym.phone && (
            <p className="text-caption text-[#8D8191] num">{formatPhonePK(gym.phone)}</p>
          )}
        </div>
      </div>
      <div className="mt-4 flex items-center justify-between border-t border-dashed border-[#ECE5EE] pt-4">
        <p className="text-caption font-semibold tracking-wide text-[#8D8191] uppercase">
          {t('payments.receipt.title')}
        </p>
        <p className="text-caption font-semibold num">{p.receipt_no}</p>
      </div>
      <p className="mt-2 font-brand text-display-lg font-bold num">
        {formatRs(p.amount, grouping)}
      </p>
      {!p.voided && (
        <p className="flex items-center gap-1 text-caption font-semibold text-[#2E7D4F]">
          <CircleCheck size={14} aria-hidden="true" />
          {t('payments.receipt.received')}
        </p>
      )}
      <dl className="mt-4 flex flex-col gap-2 border-t border-dashed border-[#ECE5EE] pt-4">
        {rows.map(([k, v]) => (
          <div key={k} className="flex justify-between gap-3 text-caption">
            <dt className="shrink-0 text-[#8D8191]">{k}</dt>
            <dd dir="auto" className="min-w-0 text-end font-semibold break-words">
              {v}
            </dd>
          </div>
        ))}
      </dl>
      {gym.receipt_footer && (
        <p dir="auto" className="mt-4 text-center text-caption text-[#4F4153]">
          {gym.receipt_footer}
        </p>
      )}
      <p className="mt-3 text-center text-[11px] text-[#8D8191]">{t('payments.receipt.powered')}</p>
      {p.voided && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center">
          <span className="-rotate-12 rounded-xl border-4 border-[#C0392B] px-4 py-1 font-display text-h1 font-bold text-[#C0392B]/90 uppercase">
            {t('payments.voided')}
          </span>
        </div>
      )}
    </div>
  )
})

/**
 * After saving a fee (and from the payments list): receipt preview, then
 * "Send receipt on WhatsApp" through the share sheet (§7.2.6, §9).
 */
export function ReceiptSheet({
  result,
  title,
  onClose,
  children,
}: {
  result: PaymentResult | null
  title?: string
  onClose: () => void
  /** Extra actions under the share buttons (collect another, void …) */
  children?: React.ReactNode
}) {
  const { t, i18n } = useTranslation()
  const { gym, settings } = useOwnerGym()
  const templates = useTemplates(gym.id)
  const cardRef = useRef<HTMLDivElement>(null)
  // The picture belongs to one result; a new result shows "not ready" until it renders.
  const [rendered, setRendered] = useState<{ of: PaymentResult; blob: Blob } | null>(null)
  const blob = rendered && rendered.of === result ? rendered.blob : null
  const [busy, setBusy] = useState(false)

  // Render the picture as soon as the sheet opens, so "Share" keeps the tap's
  // permission (the share sheet must open right after a user gesture).
  useEffect(() => {
    if (!result) return
    let stale = false
    const id = window.setTimeout(() => {
      if (!cardRef.current) return
      receiptImage(cardRef.current)
        .then((b) => !stale && setRendered({ of: result, blob: b }))
        .catch((err: unknown) => console.warn('receipt image', err))
    }, 150)
    return () => {
      stale = true
      window.clearTimeout(id)
    }
  }, [result])

  if (!result) return null
  const fileName = `${result.payment.receipt_no}.png`
  const text = receiptMessage({
    r: result,
    gymName: gym.name,
    templates: templates.data,
    language: i18n.language,
    grouping: settings.digit_grouping,
    t,
  })

  const share = async () => {
    setBusy(true)
    try {
      const how = await shareReceipt({ blob, fileName, text, phone: result.member.phone })
      if (how === 'fallback' && blob) toast.success(t('payments.savedAttach'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet open onClose={onClose} title={title ?? t('payments.receipt.title')}>
      <div className="-mx-1 flex justify-center overflow-x-auto py-1">
        <ReceiptCard ref={cardRef} r={result} />
      </div>
      {!result.payment.voided && (
        <div className="flex flex-col gap-2">
          <Button variant="whatsapp" size="lg" block disabled={busy} onClick={() => void share()}>
            <Share2 size={18} aria-hidden="true" />
            {result.member.phone ? t('payments.sendReceipt') : t('payments.shareReceipt')}
          </Button>
          <Button
            variant="secondary"
            size="md"
            block
            disabled={!blob}
            onClick={() => blob && saveReceipt(blob, fileName)}
          >
            <Download size={16} aria-hidden="true" />
            {t('payments.saveImage')}
          </Button>
        </div>
      )}
      {children}
    </Sheet>
  )
}
