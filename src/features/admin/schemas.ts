import { z } from 'zod'
import { toStoragePhonePK } from '@/lib/format'

// Messages are i18n keys, translated where the form renders them.
export const PAYMENT_METHODS = ['cash', 'jazzcash', 'easypaisa', 'bank', 'raast'] as const
/** Months the client pays for; "once" = one-time fee, lifetime access. */
export const PERIODS = ['1', '3', '6', '12', 'once'] as const
export type Period = (typeof PERIODS)[number]

export const periodMonths = (p: Period): number | null => (p === 'once' ? null : Number(p))
export const monthsPeriod = (months: number | null): Period =>
  PERIODS.find((p) => periodMonths(p) === months) ?? '1'

const phoneRequired = z
  .string()
  .trim()
  .refine((v) => toStoragePhonePK(v) !== null, 'admin.form.phoneInvalid')

const phoneOptional = z
  .string()
  .trim()
  .refine((v) => v === '' || toStoragePhonePK(v) !== null, 'admin.form.phoneInvalid')

const gymFields = {
  gym_name: z.string().trim().min(2, 'admin.form.nameShort').max(80),
  city: z.string().trim().max(80),
  address: z.string().trim().max(200),
  gym_phone: phoneOptional,
  owner_name: z.string().trim().min(2, 'admin.form.nameShort').max(80),
  owner_email: z
    .string()
    .trim()
    .toLowerCase()
    .min(1, 'auth.rules.required')
    .pipe(z.email('auth.rules.email')),
  owner_phone: phoneRequired,
}

const dealFields = {
  period: z.enum(PERIODS),
  amount: z
    .string()
    .trim()
    .regex(/^\d{1,9}$/, 'admin.deal.amountInvalid')
    .refine((v) => Number(v) > 0, 'admin.deal.amountInvalid'),
  method: z.enum(PAYMENT_METHODS),
  note: z.string().trim().max(200),
}

export const dealSchema = z.object(dealFields)
export type DealValues = z.infer<typeof dealSchema>

export const clientSchema = z.object({ ...gymFields, ...dealFields })
export type ClientValues = z.infer<typeof clientSchema>

export const editGymSchema = z.object({
  ...gymFields,
  subscription_end: z.iso.date('auth.rules.required'),
})
export type EditGymValues = z.infer<typeof editGymSchema>

/** What New client and Edit gym share. */
export type GymFieldValues = z.infer<z.ZodObject<typeof gymFields>>

/** "Iron Fitness Club" → "iron-fitness-club" (max 35, safe for the slug check). */
export function slugify(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 35)
    .replace(/-+$/g, '')
}

/** Unique internal name; the founder never has to think about it. */
export function newSlug(name: string): string {
  const tail = crypto.randomUUID().slice(0, 4)
  return `${slugify(name) || 'gym'}-${tail}`
}
