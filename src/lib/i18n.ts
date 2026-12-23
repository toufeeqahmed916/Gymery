import i18n, { type BackendModule } from 'i18next'
import { initReactI18next } from 'react-i18next'
import { isolate } from '@/lib/format'

export const LANGUAGES = ['en', 'ur'] as const
export type Language = (typeof LANGUAGES)[number]

const STORAGE_KEY = 'gymery.lang'

const isLanguage = (value: unknown): value is Language =>
  typeof value === 'string' && (LANGUAGES as readonly string[]).includes(value)

/** Saved on the device; synced to `profiles.language` when signed in. */
function initialLanguage(): Language {
  const saved = localStorage.getItem(STORAGE_KEY)
  return isLanguage(saved) ? saved : 'en'
}

/** False on a phone where nobody has picked a language yet. */
export const hasSavedLanguage = () => isLanguage(localStorage.getItem(STORAGE_KEY))

/** Keeps <html lang dir> in sync so Tailwind logical props and the Urdu font apply. */
function applyDocumentLanguage(lang: Language) {
  const html = document.documentElement
  html.lang = lang
  html.dir = lang === 'ur' ? 'rtl' : 'ltr'
}

const lang = initialLanguage()
applyDocumentLanguage(lang)

/** Each language is its own chunk: a phone only downloads the one it uses (§12). */
const loader: BackendModule = {
  type: 'backend',
  init: () => {},
  read: (language, _namespace, done) => {
    const file = language === 'ur' ? import('@/i18n/ur.json') : import('@/i18n/en.json')
    file.then(
      (m) => done(null, m.default),
      (err: unknown) => done(err as Error, null),
    )
  },
}

/** Resolves once the texts are loaded; main.tsx waits for it before rendering. */
export const i18nReady = i18n
  .use(loader)
  .use(initReactI18next)
  .init({
    lng: lang,
    // Both files have the same keys, so the second language is never fetched as a fallback.
    fallbackLng: false,
    // React already escapes HTML; this only protects dates and names inside Urdu sentences.
    // Texts that are copied or sent (passwords!) must pass `interpolation: { escapeValue: false }`.
    interpolation: { escapeValue: true, escape: isolate },
    returnNull: false,
  })

i18n.on('languageChanged', (next) => {
  if (!isLanguage(next)) return
  // i18next also fires this at start-up; the default is not the owner's choice.
  if (next === lang && !hasSavedLanguage()) return
  localStorage.setItem(STORAGE_KEY, next)
  applyDocumentLanguage(next)
})

export default i18n
