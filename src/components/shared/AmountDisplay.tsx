import { animate, useReducedMotion } from 'framer-motion'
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
  const reduce = useReducedMotion()
  const animated = countUp && !reduce
  const [shown, setShown] = useState(0)

  useEffect(() => {
    if (!animated) return
    const controls = animate(0, value, {
      duration: 0.9,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (v) => setShown(Math.round(v)),
    })
    return () => controls.stop()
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
