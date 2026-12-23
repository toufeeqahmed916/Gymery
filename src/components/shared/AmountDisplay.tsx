import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/cn'
import { splitAmount, type DigitGrouping } from '@/lib/format'

const sizeClass = {
  xl: 'text-display-xl',
  lg: 'text-display-lg',
  md: 'text-h1',
  sm: 'text-title',
} as const

const COUNT_UP_MS = 900

/**
 * Big amount with the last digit group lighter: "Rs 2,48," + "600" at 60%.
 * `countUp` animates from 0 once on mount (Home hero), respecting reduced motion.
 */
export function AmountDisplay({
  value,
  size = 'lg',
  countUp = false,
  grouping = 'lakh',
  showPrefix = true,
  className,
}: {
  value: number
  size?: keyof typeof sizeClass
  countUp?: boolean
  grouping?: DigitGrouping
  showPrefix?: boolean
  className?: string
}) {
  const { t } = useTranslation()
  const [reduce] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches)
  const animated = countUp && !reduce
  const [shown, setShown] = useState(0)

  useEffect(() => {
    if (!animated) return
    let frame = 0
    const start = performance.now()
    const step = (now: number) => {
      const p = Math.min(Math.max(now - start, 0) / COUNT_UP_MS, 1)
      setShown(Math.round(value * (1 - (1 - p) ** 4)))
      if (p < 1) frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [value, animated])

  const { head, tail } = splitAmount(animated ? shown : value, grouping)

  return (
    <span className={cn('font-brand font-bold tracking-tight num', sizeClass[size], className)}>
      {showPrefix && <span className="me-1.5">{t('common.rs')}</span>}
      {head}
      <span className="opacity-60">{tail}</span>
    </span>
  )
}
