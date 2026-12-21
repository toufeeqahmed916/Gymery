import { z } from 'zod'

const schema = z.object({
  VITE_SUPABASE_URL: z.url().optional(),
  VITE_SUPABASE_ANON_KEY: z.string().min(1).optional(),
  VITE_SALES_WHATSAPP: z.string().optional(),
  VITE_APP_URL: z.url().optional(),
})

const parsed = schema.safeParse(import.meta.env)

if (!parsed.success) {
  console.error('Invalid environment variables', z.treeifyError(parsed.error))
}

export const env = parsed.success ? parsed.data : {}

export const APP_URL = env.VITE_APP_URL ?? window.location.origin
