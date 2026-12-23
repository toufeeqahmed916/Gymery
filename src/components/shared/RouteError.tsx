import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { useRouteError } from 'react-router'
import { BrandMark } from '@/components/brand/Logo'

/**
 * Any page that cannot open: a clear sentence and a retry, never a blank screen.
 * In the first bundle, so it must not import lib/errors (that pulls in supabase-js).
 */
export function RouteError() {
  const { t } = useTranslation()
  const error = useRouteError()
  useEffect(() => console.error(error), [error])

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col items-center justify-center gap-4 px-5 text-center">
      <BrandMark size={56} />
      <p role="alert" className="text-body text-ink-2">
        {t(navigator.onLine ? 'errors.generic' : 'errors.network')}
      </p>
      <button
        type="button"
        onClick={() => window.location.reload()}
        className="btn-3d btn-3d-primary inline-flex h-[52px] items-center rounded-control px-6 text-title font-semibold"
      >
        {t('common.retry')}
      </button>
    </main>
  )
}
