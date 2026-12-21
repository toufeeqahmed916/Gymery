import 'i18next'
import type en from '@/i18n/en.json'

// Type-safe translation keys: t('foundation.heroLabel') is checked at compile time.
declare module 'i18next' {
  interface CustomTypeOptions {
    defaultNS: 'translation'
    resources: { translation: typeof en }
    returnNull: false
  }
}
