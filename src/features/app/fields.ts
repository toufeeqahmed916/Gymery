import { z } from 'zod'
import { toStoragePhonePK } from '@/lib/format'

// Shared zod pieces for owner-app forms. Form values stay strings (what inputs
// give); submit handlers convert. Messages are i18n keys.

/** Whole rupees, may be empty (= 0). */
export const rupeesOptional = z
  .string()
  .trim()
  .regex(/^\d{0,9}$/, 'form.amountInvalid')

/** Whole rupees, required. */
export const rupeesRequired = z
  .string()
  .trim()
  .regex(/^\d{1,9}$/, 'form.amountInvalid')

export const phoneOptional = z
  .string()
  .trim()
  .refine((v) => v === '' || toStoragePhonePK(v) !== null, 'form.phoneInvalid')

export const phoneRequired = z
  .string()
  .trim()
  .min(1, 'form.required')
  .refine((v) => toStoragePhonePK(v) !== null, 'form.phoneInvalid')

export const toRupees = (v: string) => (v.trim() === '' ? 0 : Number(v))

/** +923001234567 → 03001234567 for editing. */
export const toLocalPhone = (stored: string | null) => (stored ? stored.replace(/^\+92/, '0') : '')
