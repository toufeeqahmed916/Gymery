import type { TFunction } from 'i18next'
import type { Tables } from '@/types/database'
import { cardLink, messageText } from '@/features/members/lib'
import { formatDate, formatNumber, type DigitGrouping } from '@/lib/format'
import { openWhatsApp } from '@/lib/whatsapp'
import type { PaymentResult } from './api'

/** Plan + "valid till" the receipt shows: the membership this fee paid for, else the current one. */
export function receiptPlan(r: PaymentResult): { plan: string; endDate: string } | null {
  const ms = r.paid_membership ?? r.membership
  return ms ? { plan: ms.plan_name, endDate: ms.end_date } : null
}

/** WhatsApp text for a receipt (§9 "Receipt" template in the gym's own wording). */
export function receiptMessage({
  r,
  gymName,
  templates,
  language,
  grouping,
  t,
}: {
  r: PaymentResult
  gymName: string
  templates: Tables<'message_templates'>[] | undefined
  language: string
  grouping: DigitGrouping
  t: TFunction
}): string {
  const plan = receiptPlan(r)
  const vars = {
    gym_name: gymName,
    member_name: r.member.full_name,
    receipt_no: r.payment.receipt_no,
    amount: formatNumber(r.payment.amount, grouping),
    balance: formatNumber(r.member_balance, grouping),
    card_link: cardLink(r.member.card_token),
  }
  // The template talks about a plan; a fee without one (admission, other) gets a plain line.
  const text = plan
    ? messageText(templates, 'receipt', language, t('payments.receiptDefault'), {
        ...vars,
        plan: plan.plan,
        end_date: formatDate(plan.endDate),
      })
    : t('payments.receiptNoPlan', vars)
  return r.member_balance > 0
    ? `${text}\n${t('payments.receiptBalance', { amount: vars.balance })}`
    : text
}

/** Renders the receipt card to a PNG (html-to-image is loaded only when needed). */
export async function receiptImage(node: HTMLElement): Promise<Blob> {
  const { toBlob } = await import('html-to-image')
  const blob = await toBlob(node, {
    pixelRatio: 2,
    cacheBust: true,
    backgroundColor: '#ffffff',
  })
  if (!blob) throw new Error('receipt_image_failed')
  return blob
}

function download(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

/**
 * §9: share the image through the phone's share sheet (owner picks WhatsApp);
 * otherwise download it and open wa.me with the text so it can be attached.
 */
export async function shareReceipt({
  blob,
  fileName,
  text,
  phone,
}: {
  blob: Blob | null
  fileName: string
  text: string
  phone: string | null
}): Promise<'shared' | 'fallback' | 'cancelled'> {
  if (blob) {
    const file = new File([blob], fileName, { type: 'image/png' })
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], text })
        return 'shared'
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return 'cancelled'
        console.warn('share', err)
      }
    }
    download(blob, fileName)
  }
  if (phone) openWhatsApp(phone, text)
  return 'fallback'
}

/** Saves the receipt picture without sharing. */
export function saveReceipt(blob: Blob, fileName: string) {
  download(blob, fileName)
}
