import { ChevronLeft, ChevronRight, Paperclip, Plus, ReceiptText, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { toast } from 'sonner'
import { PageHeader } from '@/components/layout/PageHeader'
import { IconChip } from '@/components/shared/Avatar'
import { CategoryBar } from '@/components/shared/CategoryBar'
import { EmptyState } from '@/components/shared/Misc'
import { Button } from '@/components/ui/button'
import { Card, SectionHeader } from '@/components/ui/card'
import { ConfirmSheet } from '@/components/ui/dialog'
import { useOwnerGym } from '@/features/app/owner'
import { FormError } from '@/features/auth/AuthShell'
import { periodRange, useInsights } from '@/features/insights/api'
import { cn } from '@/lib/cn'
import { errorMessage } from '@/lib/errors'
import { formatDate, formatRs, todayPK } from '@/lib/format'
import {
  CATEGORIES,
  CATEGORY_COLORS,
  CATEGORY_ICONS,
  expenseReceiptUrl,
  useDeleteExpense,
  useExpenses,
} from './api'

type Expense = NonNullable<ReturnType<typeof useExpenses>['data']>[number]

/** §7.2.13 Expenses: month total, by type, profit / loss for the month. */
export default function ExpensesPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { gym, settings, readOnly } = useOwnerGym()
  const [back, setBack] = useState(0)
  const today = todayPK()
  const range = periodRange('month', today, back)
  const expenses = useExpenses(gym.id, range.from, range.to)
  const insights = useInsights(gym.id, range)
  const remove = useDeleteExpense(gym.id)
  const [deleting, setDeleting] = useState<Expense | null>(null)
  const g = settings.digit_grouping

  const list = expenses.data ?? []
  const total = list.reduce((s, e) => s + e.amount, 0)
  const byCat = CATEGORIES.map((c) => ({
    c,
    amount: list.filter((e) => e.category === c).reduce((s, e) => s + e.amount, 0),
  }))
    .filter((x) => x.amount > 0)
    .sort((a, b) => b.amount - a.amount)
  const collected = insights.data?.collected ?? 0
  const profit = collected - total
  const days = [...new Set(list.map((e) => e.spent_on))]

  const openReceipt = async (path: string) => {
    try {
      window.open(await expenseReceiptUrl(path), '_blank', 'noopener')
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
      <PageHeader
        title={t('expenses.title')}
        onBack={() => void navigate('/app/more')}
        action={
          !readOnly && (
            <Button size="sm" onClick={() => void navigate('/app/expenses/new')}>
              <Plus size={16} aria-hidden="true" />
              {t('expenses.add')}
            </Button>
          )
        }
      />

      <div className="flex items-center justify-between rounded-full bg-surface p-1 shadow-card">
        <Button
          variant="ghost"
          size="icon"
          aria-label={t('expenses.prevMonth')}
          onClick={() => setBack(back + 1)}
        >
          <ChevronLeft size={20} aria-hidden="true" className="rtl:rotate-180" />
        </Button>
        <p className="font-display text-title text-ink">{formatDate(range.from, 'MMMM yyyy')}</p>
        <Button
          variant="ghost"
          size="icon"
          aria-label={t('expenses.nextMonth')}
          disabled={back === 0}
          onClick={() => setBack(Math.max(0, back - 1))}
        >
          <ChevronRight size={20} aria-hidden="true" className="rtl:rotate-180" />
        </Button>
      </div>

      <Card className="grid grid-cols-3 gap-2 p-4 text-center">
        <div>
          <p className="text-caption text-ink-3">{t('expenses.collected')}</p>
          <p className="font-brand text-title font-bold text-ink num">
            {insights.data ? formatRs(collected, g) : '–'}
          </p>
        </div>
        <div>
          <p className="text-caption text-ink-3">{t('expenses.spent')}</p>
          <p className="font-brand text-title font-bold text-ink num">{formatRs(total, g)}</p>
        </div>
        <div>
          <p className="text-caption text-ink-3">
            {profit >= 0 ? t('expenses.profit') : t('expenses.loss')}
          </p>
          <p
            className={cn(
              'font-brand text-title font-bold num',
              profit >= 0 ? 'text-success' : 'text-danger',
            )}
          >
            {insights.data ? formatRs(Math.abs(profit), g) : '–'}
          </p>
        </div>
      </Card>

      {byCat.length > 0 && (
        <Card className="flex flex-col gap-4">
          <SectionHeader title={t('expenses.byType')} />
          {byCat.map(({ c, amount }) => (
            <CategoryBar
              key={c}
              icon={CATEGORY_ICONS[c]}
              color={CATEGORY_COLORS[c]}
              label={t(`expenses.categories.${c}`)}
              amount={amount}
              share={total > 0 ? amount / total : 0}
            />
          ))}
        </Card>
      )}

      {expenses.isPending && <p className="text-body text-ink-3">{t('common.loading')}</p>}
      {expenses.isLoadingError && <FormError message={errorMessage(expenses.error)} />}
      {expenses.data && list.length === 0 && (
        <Card>
          <EmptyState
            icon={ReceiptText}
            title={t('expenses.empty')}
            body={t('expenses.emptyBody')}
            action={
              !readOnly && back === 0 ? (
                <Button onClick={() => void navigate('/app/expenses/new')}>
                  <Plus size={18} aria-hidden="true" />
                  {t('expenses.add')}
                </Button>
              ) : undefined
            }
          />
        </Card>
      )}

      {days.map((day) => (
        <section key={day} className="flex flex-col gap-2">
          <h2 className="px-1 text-caption font-semibold text-ink-3">
            {formatDate(day, 'EEEE, d MMM')}
          </h2>
          <Card className="flex flex-col divide-y divide-border px-4 py-1">
            {list
              .filter((e) => e.spent_on === day)
              .map((e) => (
                <div key={e.id} className="flex items-center gap-3 py-3">
                  <IconChip icon={CATEGORY_ICONS[e.category]} color={CATEGORY_COLORS[e.category]} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-title text-ink">
                      {t(`expenses.categories.${e.category}`)}
                    </p>
                    {e.note && (
                      <p dir="auto" className="truncate text-caption text-ink-3">
                        {e.note}
                      </p>
                    )}
                  </div>
                  <span className="font-semibold text-ink num">{formatRs(e.amount, g)}</span>
                  {e.receipt_url && (
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={t('expenses.viewReceipt')}
                      onClick={() => void openReceipt(e.receipt_url as string)}
                    >
                      <Paperclip size={16} aria-hidden="true" />
                    </Button>
                  )}
                  {!readOnly && (
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={t('expenses.delete')}
                      onClick={() => setDeleting(e)}
                    >
                      <Trash2 size={16} aria-hidden="true" />
                    </Button>
                  )}
                </div>
              ))}
          </Card>
        </section>
      ))}

      <ConfirmSheet
        open={!!deleting}
        onClose={() => setDeleting(null)}
        title={t('expenses.deleteTitle')}
        body={
          deleting
            ? t('expenses.deleteBody', {
                amount: formatRs(deleting.amount, g),
                category: t(`expenses.categories.${deleting.category}`),
              })
            : ''
        }
        confirmLabel={t('expenses.delete')}
        danger
        pending={remove.isPending}
        onConfirm={() =>
          deleting &&
          remove.mutate(deleting, {
            onSuccess: () => setDeleting(null),
            onError: (err) => toast.error(errorMessage(err)),
          })
        }
      />
    </div>
  )
}
