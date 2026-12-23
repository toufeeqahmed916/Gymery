import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/cn'
import { LANGUAGES, type Language } from '@/lib/i18n'

/** EN / اردو pill switch (§6.7). Shown on sign-in, get-access and settings. */
export function LanguageToggle({ className }: { className?: string }) {
  const { t, i18n } = useTranslation()
  const current = i18n.resolvedLanguage as Language

  return (
    <fieldset
      aria-label={t('common.language')}
      className={cn('inline-flex min-w-0 rounded-full bg-surface-2 p-1', className)}
    >
      {LANGUAGES.map((lang) => (
        <button
          key={lang}
          type="button"
          aria-pressed={current === lang}
          lang={lang}
          onClick={() => void i18n.changeLanguage(lang)}
          className={cn(
            'min-h-11 rounded-full px-4 text-caption transition-colors duration-200',
            current === lang ? 'bg-surface text-ink shadow-card' : 'text-ink-3 hover:text-ink-2',
            // The Urdu font is 160 KB: only used once Urdu is on, the phone's own font until then.
            lang === 'ur' && current === 'ur' && 'font-urdu',
          )}
        >
          {t(`lang.${lang}`)}
        </button>
      ))}
    </fieldset>
  )
}
