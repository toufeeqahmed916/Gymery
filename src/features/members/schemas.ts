import { z } from 'zod'
import { phoneRequired, rupeesOptional, toRupees } from '@/features/app/fields'
import { toStoragePhonePK } from '@/lib/format'
import type { Gender, PaymentMethod } from '@/types/database'

export const GENDERS = ['male', 'female', 'other'] as const
export const METHODS = ['cash', 'jazzcash', 'easypaisa', 'bank', 'raast', 'other'] as const

const optionalDate = z.union([z.literal(''), z.iso.date('form.dateInvalid')])

export const memberFieldsSchema = z.object({
  full_name: z.string().trim().min(2, 'form.nameShort').max(80),
  phone: phoneRequired,
  gender: z.enum(['', ...GENDERS]),
  join_date: z.iso.date('form.required'),
  dob: optionalDate,
  cnic: z
    .string()
    .trim()
    .refine((v) => v === '' || /^\d{5}-?\d{7}-?\d$/.test(v), 'members.form.cnicInvalid'),
  emergency_contact: z.string().trim().max(80),
  goal: z.string().trim().max(120),
  health_notes: z.string().trim().max(500),
  trainer_id: z.string(),
})
export type MemberFieldsValues = z.infer<typeof memberFieldsSchema>

export const newMemberSchema = memberFieldsSchema
  .extend({
    plan_id: z.string(),
    start_date: optionalDate,
    admission_fee: rupeesOptional,
    discount: rupeesOptional,
    discount_reason: z.string().trim().max(120),
    payment_amount: rupeesOptional,
    payment_method: z.enum(METHODS),
  })
  .refine((v) => toRupees(v.discount) === 0 || v.discount_reason.length > 0, {
    path: ['discount_reason'],
    message: 'members.form.reasonRequired',
  })
export type NewMemberValues = z.infer<typeof newMemberSchema>

/** Form strings → the jsonb the RPC / table update expects. */
export function memberFieldsToRow(v: MemberFieldsValues) {
  const cnic = v.cnic.replace(/\D/g, '')
  return {
    full_name: v.full_name,
    phone: toStoragePhonePK(v.phone),
    gender: (v.gender || null) as Gender | null,
    join_date: v.join_date,
    dob: v.dob || null,
    cnic: cnic ? `${cnic.slice(0, 5)}-${cnic.slice(5, 12)}-${cnic.slice(12)}` : null,
    emergency_contact: v.emergency_contact || null,
    goal: v.goal || null,
    health_notes: v.health_notes || null,
    trainer_id: v.trainer_id || null,
  }
}

export type Method = PaymentMethod
