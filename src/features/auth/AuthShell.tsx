import { CalendarCheck2, MessageCircle, QrCode } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Logo } from '@/components/brand/Logo'
import { LanguageToggle } from '@/components/shared/LanguageToggle'

/**
 * Public auth layout: logo + language toggle on top, one narrow column.
 * On desktop a plum brand panel sits beside the form.
 */
export function AuthShell({ children, top }: { children: ReactNode; top?: ReactNode }) {
  const { t } = useTranslation()
  return (
    <div className="min-h-dvh bg-bg lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <aside className="relative hidden overflow-hidden bg-gradient-hero p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -start-24 -top-24 size-96 rounded-full bg-white/10 blur-3xl"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -end-24 -bottom-24 size-96 rounded-full bg-[#B077BA]/30 blur-3xl"
        />
        <span lang="en" className="relative font-brand text-h1 font-bold">
          Gymery
        </span>
        <div className="relative max-w-md">
          <p className="font-display text-display-lg">{t('app.tagline')}</p>
          <p className="mt-4 text-title font-normal text-white/75">{t('app.pitch')}</p>
          <ul className="mt-10 flex flex-col gap-3 text-body text-white/85">
            {[
              { icon: CalendarCheck2, text: t('getAccess.owes.title') },
              { icon: QrCode, text: t('getAccess.qr.title') },
              { icon: MessageCircle, text: t('getAccess.receipts.title') },
            ].map(({ icon: Icon, text }) => (
              <li key={text} className="flex items-center gap-3">
                <span className="grid size-9 place-items-center rounded-full glass-panel">
                  <Icon size={18} aria-hidden="true" />
                </span>
                {text}
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-caption text-white/60">{t('app.poweredBy')}</p>
      </aside>

      <div className="flex min-h-dvh flex-col">
        <header className="mx-auto flex w-full max-w-md items-center justify-between gap-3 px-5 pt-4">
          {top ?? <Logo size={32} className="lg:invisible" />}
          <LanguageToggle />
        </header>
        <main className="mx-auto flex w-full max-w-md flex-1 flex-col px-5 pt-8 pb-10 lg:justify-center lg:pt-0">
          {children}
        </main>
      </div>
    </div>
  )
}

/** Inline form error (role=alert so screen readers announce it). */
export function FormError({ message }: { message: string | null }) {
  if (!message) return null
  return (
    <p role="alert" className="rounded-control bg-surface-2 px-4 py-3 text-body text-danger">
      {message}
    </p>
  )
}
