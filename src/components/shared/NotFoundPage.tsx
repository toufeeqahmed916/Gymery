import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { LogoMark } from '@/components/brand/Logo'

export default function NotFoundPage() {
  const { t } = useTranslation()
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col items-center justify-center gap-4 px-5 text-center">
      <LogoMark height={48} />
      <h1 className="font-display text-h1 text-ink">{t('notFound.title')}</h1>
      <p className="text-ink-2">{t('notFound.body')}</p>
      <Link
        to="/"
        className="btn-3d btn-3d-primary inline-flex h-[52px] items-center rounded-control px-6 text-title font-semibold"
      >
        {t('common.goHome')}
      </Link>
    </main>
  )
}
