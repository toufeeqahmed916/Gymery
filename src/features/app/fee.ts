import type { TFunction } from 'i18next'
import { formatRs } from '@/lib/format'

/** The fee agreed with this gym: "Rs 5,000 / month", "Rs 12,000 / 3 months", "Rs 20,000 one-time". */
export function feeLabel(
  t: TFunction,
  g: { fee_amount: number | null; fee_months: number | null },
): string | null {
  if (!g.fee_amount) return null
  const amount = formatRs(g.fee_amount)
  return g.fee_months === null
    ? t('fee.deal.once', { amount })
    : t('fee.deal.every', { amount, count: g.fee_months })
}
