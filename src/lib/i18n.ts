import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import en from '@/i18n/en.json'
import ur from '@/i18n/ur.json'

export const LANGUAGES = ['en', 'ur'] as const
export type Language = (typeof LANGUAGES)[number]

const STORAGE_KEY = 'gymery.lang'

const isLanguage = (value: unknown): value is Language =>
  typeof value === 'string' && (LANGUAGES as readonly string[]).includes(value)

/** Saved locally for now; synced to `profiles.language` once auth exists (Phase 3). */
function initialLanguage(): Language {
  const saved = localStorage.getItem(STORAGE_KEY)
  return isLanguage(saved) ? saved : 'en'
}

/** Keeps <html lang dir> in sync so Tailwind logical props and the Urdu font apply. */
function applyDocumentLanguage(lang: Language) {
  const html = document.documentElement
  html.lang = lang
  html.dir = lang === 'ur' ? 'rtl' : 'ltr'
}

const lang = initialLanguage()
applyDocumentLanguage(lang)

void i18n.use(initReactI18next).init({
  resources: { en: { translation: en }, ur: { translation: ur } },
  lng: lang,
  fallbackLng: 'en',
  interpolation: { escapeValue: false },
  returnNull: false,
})

i18n.on('languageChanged', (next) => {
  if (!isLanguage(next)) return
  localStorage.setItem(STORAGE_KEY, next)
  applyDocumentLanguage(next)
})

export default i18n
