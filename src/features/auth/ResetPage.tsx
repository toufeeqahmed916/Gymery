import { LinkIcon, LoaderCircle } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'
import { PageHeader } from '@/components/layout/PageHeader'
import { EmptyState } from '@/components/shared/Misc'
import { supabase } from '@/lib/supabase'
import { AuthShell } from './AuthShell'
import { NewPasswordForm } from './NewPasswordForm'

type LinkState = 'checking' | 'ready' | 'expired'

/** Opened from the reset email. Supabase reads the token from the URL and signs the user in. */
export default function ResetPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [linkState, setLinkState] = useState<LinkState>('checking')

  useEffect(() => {
    let active = true
    const hash = new URLSearchParams(window.location.hash.slice(1))
    const query = new URLSearchParams(window.location.search)
    const urlError = hash.get('error') ?? query.get('error')

    // getSession waits until supabase-js has processed the token in the URL
    void supabase.auth.getSession().then(({ data }) => {
      if (!active) return
      setLinkState(data.session && !urlError ? 'ready' : 'expired')
    })
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY' && active) setLinkState('ready')
    })
    return () => {
      active = false
      sub.subscription.unsubscribe()
    }
  }, [])

  return (
    <AuthShell>
      <PageHeader title={t('auth.resetTitle')} onBack={() => void navigate('/login')} />
      {linkState === 'checking' && (
        <output className="mt-10 flex items-center justify-center gap-2 text-ink-3">
          <LoaderCircle size={18} className="animate-spin" aria-hidden="true" />
          {t('auth.checkingLink')}
        </output>
      )}
      {linkState === 'expired' && (
        <EmptyState
          icon={LinkIcon}
          title={t('auth.resetExpired')}
          className="mt-8"
          action={
            <Link
              to="/forgot"
              className="btn-3d btn-3d-primary inline-flex h-11 items-center rounded-control px-5 text-body font-semibold"
            >
              {t('auth.requestNew')}
            </Link>
          }
        />
      )}
      {linkState === 'ready' && (
        <div className="mt-6 flex flex-col gap-4">
          <p className="text-body text-ink-2">{t('auth.resetBody')}</p>
          <NewPasswordForm />
        </div>
      )}
    </AuthShell>
  )
}
