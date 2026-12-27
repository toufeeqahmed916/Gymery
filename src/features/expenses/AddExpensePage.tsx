import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { toast } from 'sonner'
import { AmountEntry } from '@/components/shared/AmountEntry'
import { ProofPicker } from '@/components/shared/ProofPicker'
import { TileGrid } from '@/components/shared/TileGrid'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Field } from '@/components/ui/input'
import { useOwnerGym } from '@/features/app/owner'
import { FormError } from '@/features/auth/AuthShell'
import { errorMessage } from '@/lib/errors'
import { formatRs, todayPK } from '@/lib/format'
import type { ExpenseCategory } from '@/types/database'
import { CATEGORIES, CATEGORY_ICONS, useAddExpense } from './api'

/** §7.2.13 Add expense (AmountEntry pattern, ref 1 right). */
export default function AddExpensePage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { gym, settings, readOnly } = useOwnerGym()
  const add = useAddExpense(gym.id)
  // one id per form: a double tap never saves the expense twice
  const [id, setId] = useState(() => crypto.randomUUID())
  const [amount, setAmount] = useState(0)
  const [category, setCategory] = useState<ExpenseCategory | null>(null)
  const [date, setDate] = useState(todayPK())
  const [note, setNote] = useState('')
  const [receipt, setReceipt] = useState<File | null>(null)
  const [errors, setErrors] = useState<{ amount?: string; category?: string; note?: string }>({})
  const [formError, setFormError] = useState<string | null>(null)

  if (readOnly) {
    return (
      <Card>
        <p>{t('app.readOnlyHint')}</p>
      </Card>
    )
  }

  const submit = () => {
    const e: typeof errors = {}
    if (amount <= 0) e.amount = t('form.amountInvalid')
    if (!category) e.category = t('expenses.pickCategory')
    if (category === 'other' && !note.trim()) e.note = t('form.required')
    setErrors(e)
    // The amount sits at the top of the page, so its message is repeated next to Save.
    const futureDate = date > todayPK() ? t('payments.errors.futureDate') : null
    setFormError(e.amount ?? futureDate)
    if (Object.keys(e).length || futureDate || !category) return
    add.mutate(
      { id, category, amount, spent_on: date, note: note.trim() || null, receipt },
      {
        onSuccess: (r) => {
          if (r.receiptFailed) toast.warning(t('expenses.receiptFailed'))
          toast.success(t('expenses.saved', { amount: formatRs(amount, settings.digit_grouping) }))
          setId(crypto.randomUUID())
          void navigate('/app/expenses', { replace: true })
        },
        onError: (err) => setFormError(errorMessage(err)),
      },
    )
  }

  return (
    <div className="-mx-5 -mt-5 lg:mx-auto lg:mt-0 lg:w-full lg:max-w-xl lg:overflow-hidden lg:rounded-hero lg:shadow-card">
      <AmountEntry
        title={t('app.addExpense')}
        amount={amount}
        onAmountChange={(v) => {
          setAmount(v)
          setErrors((x) => ({ ...x, amount: undefined }))
          setFormError(null)
        }}
        subline={errors.amount ?? (category ? t(`expenses.categories.${category}`) : undefined)}
        onBack={() => void navigate(-1)}
      >
        <section className="flex flex-col gap-2">
          <h2 className="text-caption font-semibold text-ink-2">{t('expenses.category')}</h2>
          <TileGrid
            label={t('expenses.category')}
            value={category}
            onChange={(c) => {
              setCategory(c)
              setErrors((x) => ({ ...x, category: undefined }))
            }}
            tiles={CATEGORIES.map((c) => ({
              value: c,
              label: t(`expenses.categories.${c}`),
              icon: CATEGORY_ICONS[c],
            }))}
          />
          {errors.category && <p className="text-caption text-danger">{errors.category}</p>}
        </section>
        <div className="grid grid-cols-2 gap-3">
          <Field
            label={t('fee.date')}
            type="date"
            max={todayPK()}
            value={date}
            onChange={(e) => {
              setDate(e.target.value || todayPK())
              setFormError(null)
            }}
          />
          <ProofPicker file={receipt} onChange={setReceipt} />
        </div>
        <Field
          label={
            category === 'other' ? t('fee.note') : `${t('fee.note')} (${t('common.optional')})`
          }
          placeholder={t('expenses.notePlaceholder')}
          value={note}
          error={errors.note}
          maxLength={200}
          onChange={(e) => setNote(e.target.value)}
        />
        <FormError message={formError} />
        <Button size="lg" block disabled={add.isPending} onClick={submit}>
          {t('expenses.save', { amount: formatRs(amount, settings.digit_grouping) })}
        </Button>
      </AmountEntry>
    </div>
  )
}
