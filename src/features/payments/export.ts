import type { TFunction } from 'i18next'
import { formatDate, formatTime } from '@/lib/format'
import type { Payment } from './api'

/** The month's payments as an Excel sheet (SheetJS, loaded only on export). */
export async function exportPayments({
  payments,
  month,
  names,
  invoices,
  t,
}: {
  payments: Payment[]
  month: string
  names: Map<string, { full_name: string; member_code: string }>
  invoices: Record<string, { description: string | null }>
  t: TFunction
}) {
  const XLSX = await import('xlsx')
  const rows = [...payments]
    .sort((a, b) => a.paid_at.localeCompare(b.paid_at))
    .map((p) => {
      const m = names.get(p.member_id)
      return {
        [t('payments.cols.receipt')]: p.receipt_no,
        [t('payments.cols.date')]: formatDate(p.paid_at, 'yyyy-MM-dd'),
        [t('payments.cols.time')]: formatTime(p.paid_at),
        [t('payments.cols.member')]: m?.full_name ?? '',
        [t('payments.cols.code')]: m?.member_code ?? '',
        [t('payments.cols.amount')]: p.amount,
        [t('payments.cols.method')]: t(`fee.methods.${p.method}`),
        [t('payments.cols.for')]: (p.invoice_id && invoices[p.invoice_id]?.description) || '',
        [t('payments.cols.note')]: p.note ?? '',
        [t('payments.cols.voided')]: p.voided ? t('common.yes') : '',
        [t('payments.cols.voidReason')]: p.void_reason ?? '',
      }
    })
  const sheet = XLSX.utils.json_to_sheet(rows)
  const book = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(book, sheet, month)
  XLSX.writeFile(book, `gymery-payments-${month}.xlsx`)
}
