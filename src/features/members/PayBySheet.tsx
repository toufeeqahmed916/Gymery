import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Sheet } from '@/components/ui/dialog'
import { Field } from '@/components/ui/input'
import { FormError } from '@/features/auth/AuthShell'
import { cn } from '@/lib/cn'
import { plusDays } from '@/lib/cycle'
import { errorMessage } from '@/lib/errors'
import { formatDate, todayPK } from '@/lib/format'
import { useSetPayBy } from './api'

const QUICK = [1, 3, 7] as const
const MAX_DAYS = 31

/** "I will pay on 1 Jan": check-in works and reminders wait until that day. */
export function PayBySheet({
  gymId,
  member,
  saveLabel,
  onClose,
  onSaved,
}: {
  gymId: string
  member: { id: string; full_name: string; pay_by: string | null }
  saveLabel?: string
  onClose: () => void
  onSaved?: () => void
}) {
  const { t } = useTranslation()
  const save = useSetPayBy(gymId, member.id)
  const today = todayPK()
  const [date, setDate] = useState(
    member.pay_by && member.pay_by >= today ? member.pay_by : plusDays(today, 3),
  )
  const [error, setError] = useState<string | null>(null)

  const submit = (value: string | null) => {
    if (value !== null && (value < today || value > plusDays(today, MAX_DAYS)))
      return setError(t('errors.rpc.invalid_pay_by'))
    setError(null)
    save.mutate(value, {
      onSuccess: () => {
        toast.success(
          value
            ? t('members.payLater.saved', { date: formatDate(value, 'd MMM') })
            : t('members.payLater.removed'),
        )
        onClose()
        if (value) onSaved?.()
      },
      onError: (err) => setError(errorMessage(err)),
    })
  }

  return (
    <Sheet open onClose={onClose} title={t('members.payLater.title')} className="text-start">
      <p className="text-body text-ink-2">{t('members.payLater.body')}</p>
      <div className="grid grid-cols-3 gap-2">
        {QUICK.map((n) => {
          const value = plusDays(today, n)
          return (
            <button
              key={n}
              type="button"
              aria-pressed={date === value}
              onClick={() => setDate(value)}
              className={cn(
                'flex min-h-14 flex-col items-center justify-center rounded-tile border-[1.5px] px-2 py-2 transition-all active:scale-[0.99]',
                date === value
                  ? 'border-brand-900 bg-brand-50 dark:border-brand-400 dark:bg-primary-soft'
                  : 'border-border bg-surface',
              )}
            >
              <span className="text-body font-semibold text-ink">
                {t('members.payLater.inDays', { count: n })}
              </span>
              <span className="text-caption text-ink-2">{formatDate(value, 'd MMM')}</span>
            </button>
          )
        })}
      </div>
      <Field
        label={t('members.payLater.date')}
        type="date"
        min={today}
        max={plusDays(today, MAX_DAYS)}
        value={date}
        onChange={(e) => setDate(e.target.value)}
      />
      {error && <FormError message={error} />}
      <Button size="lg" block disabled={save.isPending || !date} onClick={() => submit(date)}>
        {saveLabel ?? t('common.save')}
      </Button>
      {member.pay_by && (
        <Button variant="ghost" block disabled={save.isPending} onClick={() => submit(null)}>
          {t('members.payLater.remove')}
        </Button>
      )}
    </Sheet>
  )
}
