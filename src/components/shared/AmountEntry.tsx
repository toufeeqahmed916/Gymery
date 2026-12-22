import { ArrowLeft } from 'lucide-react'
import { useId, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/cn'
import { formatNumber } from '@/lib/format'

/**
 * Ref 1 "Add expense" pattern, used for Collect fee and Add expense:
 * plum header with back, title, editable display-lg amount, sub-line;
 * then a white sheet (children) overlapping the header.
 */
export function AmountEntry({
  title,
  amount,
  onAmountChange,
  subline,
  onBack,
  children,
  className,
}: {
  title: string
  amount: number
  onAmountChange: (value: number) => void
  subline?: string
  onBack?: () => void
  children: ReactNode
  className?: string
}) {
  const { t } = useTranslation()
  const inputId = useId()
  return (
    <div className={cn('flex flex-col', className)}>
      <header className="bg-gradient-hero px-5 pt-4 pb-12 text-white">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={onBack}
            aria-label={t('common.back')}
            className="grid size-11 place-items-center rounded-full glass-panel"
          >
            <ArrowLeft size={20} className="rtl:rotate-180" />
          </button>
          <h1 className="font-display text-title">{title}</h1>
          <span className="size-11" aria-hidden="true" />
        </div>
        <label htmlFor={inputId} className="mt-6 block text-center text-caption text-white/70">
          {t('fee.enterAmount')}
        </label>
        <div className="mt-1 flex items-baseline justify-center gap-2 font-brand num">
          <span className="text-h1 font-bold text-white/70">{t('common.rs')}</span>
          <input
            id={inputId}
            inputMode="numeric"
            autoComplete="off"
            value={amount ? formatNumber(amount) : ''}
            placeholder="0"
            onChange={(e) => {
              const digits = e.target.value.replace(/\D/g, '').slice(0, 9)
              onAmountChange(digits ? Number(digits) : 0)
            }}
            size={Math.max(String(formatNumber(amount || 0)).length, 1)}
            className="min-w-[1ch] bg-transparent text-center text-display-lg font-bold text-white caret-white outline-none placeholder:text-white/40"
          />
        </div>
        {subline && <p className="mt-1 text-center text-caption text-white/70">{subline}</p>}
      </header>
      <div className="-mt-7 flex flex-col gap-5 rounded-t-[28px] bg-surface px-5 pt-6 pb-6">
        {children}
      </div>
    </div>
  )
}
