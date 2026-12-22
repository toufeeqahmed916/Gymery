import { z } from 'zod'
import { rupeesOptional, rupeesRequired, toRupees } from '@/features/app/fields'
import type { PlanTag } from '@/types/database'

export const DURATION_UNITS = ['days', 'months', 'years'] as const
export type DurationUnit = (typeof DURATION_UNITS)[number]
const UNIT_DAYS: Record<DurationUnit, number> = { days: 1, months: 30, years: 365 }

/** 90 → { value: 3, unit: 'months' }; 45 → { value: 45, unit: 'days' }. */
export function splitDuration(days: number): { value: number; unit: DurationUnit } {
  if (days % 365 === 0) return { value: days / 365, unit: 'years' }
  if (days % 30 === 0) return { value: days / 30, unit: 'months' }
  return { value: days, unit: 'days' }
}

export const planSchema = z
  .object({
    name: z.string().trim().min(1, 'form.required').max(40),
    duration: z
      .string()
      .trim()
      .regex(/^\d{1,4}$/, 'plans.form.durationInvalid'),
    unit: z.enum(DURATION_UNITS),
    price: rupeesRequired,
    admission_fee: rupeesOptional,
    freeze_max_days: z
      .string()
      .trim()
      .regex(/^\d{0,3}$/, 'form.numberInvalid'),
    tag: z.enum(['none', 'popular', 'best_value']),
    perks: z.string().trim().max(300),
  })
  .refine(
    (v) => {
      const days = Number(v.duration) * UNIT_DAYS[v.unit]
      return days >= 1 && days <= 1095
    },
    { path: ['duration'], message: 'plans.form.durationInvalid' },
  )
export type PlanFormValues = z.infer<typeof planSchema>

export function planToRow(v: PlanFormValues) {
  return {
    name: v.name,
    duration_days: Number(v.duration) * UNIT_DAYS[v.unit],
    price: toRupees(v.price),
    admission_fee: toRupees(v.admission_fee),
    freeze_max_days: toRupees(v.freeze_max_days),
    tag: v.tag === 'none' ? null : (v.tag as PlanTag),
    perks: v.perks
      .split(/[\n,،]/)
      .map((p) => p.trim())
      .filter(Boolean)
      .slice(0, 8),
  }
}
