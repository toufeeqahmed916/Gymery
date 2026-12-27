import { AppWindow, LogOut } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, Outlet, useNavigate } from 'react-router'
import { toast } from 'sonner'
import { Logo } from '@/components/brand/Logo'
import { LanguageToggle } from '@/components/shared/LanguageToggle'
import { openOwnGym, signOut } from '@/features/auth/session'
import { errorMessage } from '@/lib/errors'

/** Super admin shell: brand top bar, open app, language, sign out. One column, max 1200px. */
export default function AdminLayout() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [opening, setOpening] = useState(false)

  const openApp = async () => {
    setOpening(true)
    try {
      await openOwnGym()
      await navigate('/app')
    } catch (err) {
      console.error(err)
      toast.error(errorMessage(err))
      setOpening(false)
    }
  }

  return (
    <div className="min-h-dvh bg-bg">
      <header className="sticky top-0 z-20 border-b bg-bg/90 backdrop-blur">
        <div className="mx-auto flex max-w-[1200px] items-center gap-3 px-5 py-3">
          <Link to="/admin" className="flex min-h-11 min-w-0 items-center gap-2">
            <Logo height={20} />
            <span className="rounded-full bg-primary-soft px-2.5 py-1 text-micro text-accent-strong uppercase">
              {t('admin.title')}
            </span>
          </Link>
          <div className="ms-auto flex items-center gap-2">
            <LanguageToggle className="hidden sm:inline-flex" />
            <button
              type="button"
              disabled={opening}
              onClick={() => void openApp()}
              aria-label={`${t('admin.openApp')}: ${t('admin.openAppHint')}`}
              className="btn-3d btn-3d-secondary inline-flex h-11 min-w-11 items-center justify-center gap-2 rounded-full text-body font-semibold sm:px-4"
            >
              <AppWindow size={18} aria-hidden="true" />
              <span className="hidden sm:inline">{t('admin.openApp')}</span>
            </button>
            <button
              type="button"
              onClick={() => void signOut().then(() => navigate('/login', { replace: true }))}
              aria-label={t('auth.signOut')}
              className="btn-3d btn-3d-secondary grid size-11 place-items-center rounded-full"
            >
              <LogOut size={18} aria-hidden="true" className="rtl:rotate-180" />
            </button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-[1200px] px-5 pt-5 pb-16">
        <Outlet />
      </main>
    </div>
  )
}
