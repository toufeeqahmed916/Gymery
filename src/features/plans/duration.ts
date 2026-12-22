import { useTranslation } from 'react-i18next'
import { splitDuration } from './schemas'

/** 90 → "3 months", 45 → "45 days" (EN/UR plurals). */
export function useDurationLabel() {
  const { t } = useTranslation()
  return (days: number) => {
    const { value, unit } = splitDuration(days)
    return t(`plans.duration.${unit}`, { count: value })
  }
}
