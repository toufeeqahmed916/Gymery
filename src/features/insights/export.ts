import type { TFunction } from 'i18next'
import type { Gym } from '@/features/auth/session'
import { supabase } from '@/lib/supabase'
import { formatDate, formatTime } from '@/lib/format'
import type { ExpenseCategory, PaymentMethod } from '@/types/database'
import type { Insights } from './api'

/** Excel with the period summary, revenue by plan / method, expenses and payments. */
export async function exportInsights(gym: Gym, d: Insights, t: TFunction) {
  const XLSX = await import('xlsx')
  const [payments, expenses] = await Promise.all([
    supabase
      .from('payments')
      .select('receipt_no, amount, method, paid_at, voided')
      .eq('gym_id', gym.id)
      .eq('voided', false)
      .gte('paid_at', `${d.from}T00:00:00+05:00`)
      .lte('paid_at', `${d.to}T23:59:59+05:00`)
      .order('paid_at'),
    supabase
      .from('expenses')
      .select('category, amount, spent_on, note')
      .eq('gym_id', gym.id)
      .gte('spent_on', d.from)
      .lte('spent_on', d.to)
      .order('spent_on'),
  ])
  if (payments.error) throw payments.error
  if (expenses.error) throw expenses.error

  const book = XLSX.utils.book_new()
  const add = (rows: Record<string, unknown>[], name: string) =>
    XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(rows), name.slice(0, 31))
  const item = t('insights.exportCols.item')
  const value = t('insights.exportCols.value')

  add(
    [
      [t('insights.exportCols.period'), `${d.from} – ${d.to}`],
      [t('insights.collectedSoFar'), d.collected],
      [t('insights.exportCols.previous'), d.collected_prev],
      [t('insights.expenses'), d.expenses],
      [d.profit >= 0 ? t('insights.profit') : t('insights.loss'), d.profit],
      [t('insights.ptRevenue'), d.pt_revenue],
      [t('insights.newMembers'), d.new_members],
      [t('insights.renewals'), d.renewals],
      [t('insights.churned'), d.churned],
      [t('insights.renewalRate'), d.ended ? `${Math.round((d.renewed / d.ended) * 100)}%` : '–'],
      [t('insights.referrals'), d.referrals],
      [t('insights.leadsJoined'), `${d.leads_joined}/${d.leads}`],
    ].map(([k, v]) => ({ [item]: k, [value]: v })),
    t('insights.exportCols.summary'),
  )
  add(
    d.by_plan.map((p) => ({
      [item]:
        p.kind === 'plan'
          ? p.name
          : t(`payments.invoiceTypes.${p.name as 'pt'}`, { defaultValue: p.name }),
      [value]: p.amount,
    })),
    t('insights.revenueByPlan'),
  )
  add(
    (Object.entries(d.by_method) as [PaymentMethod, number][]).map(([m, v]) => ({
      [item]: t(`fee.methods.${m}`),
      [value]: Number(v),
    })),
    t('insights.byMethod'),
  )
  add(
    (payments.data ?? []).map((p) => ({
      [t('payments.cols.receipt')]: p.receipt_no,
      [t('payments.cols.date')]: formatDate(p.paid_at, 'yyyy-MM-dd'),
      [t('payments.cols.time')]: formatTime(p.paid_at),
      [t('payments.cols.amount')]: Number(p.amount),
      [t('payments.cols.method')]: t(`fee.methods.${p.method}`),
    })),
    t('payments.title'),
  )
  add(
    (expenses.data ?? []).map((e) => ({
      [t('payments.cols.date')]: e.spent_on,
      [t('expenses.category')]: t(`expenses.categories.${e.category as ExpenseCategory}`),
      [t('payments.cols.amount')]: Number(e.amount),
      [t('fee.note')]: e.note ?? '',
    })),
    t('expenses.title'),
  )
  XLSX.writeFile(book, `gymery-${gym.slug}-insights-${d.from}-${d.to}.xlsx`)
}
