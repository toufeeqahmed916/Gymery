import { z } from 'zod'
import { toStoragePhonePK } from '@/lib/format'

// Messages are i18n keys, translated where the form renders them.
const SLUG = /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/
export const TIERS = ['starter', 'growth', 'pro'] as const
export const PAYMENT_METHODS = ['jazzcash', 'easypaisa', 'bank', 'raast', 'cash', 'other'] as const

const phoneRequired = z
  .string()
  .trim()
  .refine((v) => toStoragePhonePK(v) !== null, 'admin.form.phoneInvalid')

const phoneOptional = z
  .string()
  .trim()
  .refine((v) => v === '' || toStoragePhonePK(v) !== null, 'admin.form.phoneInvalid')

const isoDate = z.iso.date('auth.rules.required')

export const gymFieldsSchema = z.object({
  gym_name: z.string().trim().min(2, 'admin.form.nameShort').max(80),
  slug: z.string().trim().toLowerCase().regex(SLUG, 'admin.form.slugInvalid'),
  city: z.string().trim().max(80),
  address: z.string().trim().max(200),
  gym_phone: phoneOptional,
  owner_name: z.string().trim().min(2, 'admin.form.nameShort').max(80),
  owner_phone: phoneRequired,
  plan_tier: z.enum(TIERS),
  subscription_end: isoDate,
})

export const newGymSchema = gymFieldsSchema.extend({
  owner_email: z
    .string()
    .trim()
    .toLowerCase()
    .min(1, 'auth.rules.required')
    .pipe(z.email('auth.rules.email')),
})
export type NewGymValues = z.infer<typeof newGymSchema>

export const editGymSchema = gymFieldsSchema
export type EditGymValues = z.infer<typeof editGymSchema>

export const subscriptionPaymentSchema = z
  .object({
    amount: z
      .string()
      .trim()
      .regex(/^\d{1,9}$/, 'admin.detail.amountInvalid')
      .refine((v) => Number(v) > 0, 'admin.detail.amountInvalid'),
    method: z.enum(PAYMENT_METHODS),
    period_from: isoDate,
    period_to: isoDate,
    note: z.string().trim().max(200),
  })
  .refine((v) => v.period_to >= v.period_from, {
    path: ['period_to'],
    message: 'admin.detail.periodInvalid',
  })
export type SubscriptionPaymentValues = z.infer<typeof subscriptionPaymentSchema>

/** "Iron Fitness Club" → "iron-fitness-club" (max 40, safe for the slug check). */
export function slugify(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/g, '')
}
