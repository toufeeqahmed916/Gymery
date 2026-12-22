// zod/mini: same validation as zod, a fraction of the size. The auth screens
// are the first thing a phone loads, so they stay light (§12).
import * as z from 'zod/mini'

// Messages are i18n keys; forms translate them when rendering (§13).
export const emailSchema = z
  .string()
  .check(z.trim(), z.minLength(1, 'auth.rules.required'), z.email('auth.rules.email'))

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().check(z.minLength(1, 'auth.rules.required')),
})
export type LoginValues = z.infer<typeof loginSchema>

export const forgotSchema = z.object({ email: emailSchema })
export type ForgotValues = z.infer<typeof forgotSchema>

export const newPasswordSchema = z
  .object({
    password: z.string().check(z.minLength(8, 'auth.rules.min'), z.maxLength(72, 'auth.rules.min')),
    confirm: z.string().check(z.minLength(1, 'auth.rules.required')),
  })
  .check(
    z.refine((v) => v.password === v.confirm, { path: ['confirm'], message: 'auth.rules.match' }),
  )
export type NewPasswordValues = z.infer<typeof newPasswordSchema>
