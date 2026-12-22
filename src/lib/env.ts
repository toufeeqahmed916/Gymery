// Public env values (bundled into the app). Kept dependency-free on purpose:
// this module loads on the login route, which must stay small (§12).
const raw = import.meta.env

const isUrl = (value: unknown): value is string => {
  if (typeof value !== 'string' || !value) return false
  try {
    new URL(value)
    return true
  } catch {
    return false
  }
}

const url = (key: string) => {
  const value: unknown = raw[key]
  if (value === undefined || value === '') return undefined
  if (!isUrl(value)) {
    console.error(`Invalid environment variable ${key}: not a URL`)
    return undefined
  }
  return value
}

const text = (key: string) => {
  const value: unknown = raw[key]
  return typeof value === 'string' && value.trim() ? value.trim() : undefined
}

export const env = {
  VITE_SUPABASE_URL: url('VITE_SUPABASE_URL'),
  VITE_SUPABASE_ANON_KEY: text('VITE_SUPABASE_ANON_KEY'),
  VITE_SALES_WHATSAPP: text('VITE_SALES_WHATSAPP'),
  VITE_APP_URL: url('VITE_APP_URL'),
}

export const APP_URL = (env.VITE_APP_URL ?? window.location.origin).replace(/\/+$/, '')

/** Founder's WhatsApp number for "Get Gymery" / "Contact Gymery" buttons. */
export const SALES_WHATSAPP = env.VITE_SALES_WHATSAPP ?? ''
