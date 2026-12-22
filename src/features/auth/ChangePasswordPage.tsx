import { KeyRound, LogOut } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useLoaderData, useNavigate } from 'react-router'
import { IconChip } from '@/components/shared/Avatar'
import { AuthShell } from './AuthShell'
import { NewPasswordForm } from './NewPasswordForm'
import { signOut, type changePasswordLoader } from './session'

/** Forced on first sign-in while must_change_password is true (§2, §11). */
export default function ChangePasswordPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const state = useLoaderData<typeof changePasswordLoader>()

  return (
    <AuthShell>
      <div className="flex flex-col gap-3">
        <IconChip icon={KeyRound} size={48} />
        <h1 className="font-display text-h1 text-ink">{t('auth.changeTitle')}</h1>
        <p className="text-body text-ink-2">{t('auth.changeBody')}</p>
        <p dir="ltr" className="text-caption text-ink-3 rtl:text-end">
          {state.email}
        </p>
      </div>
      <div className="mt-6">
        <NewPasswordForm />
      </div>
      <button
        type="button"
        onClick={() => void signOut().then(() => navigate('/login', { replace: true }))}
        className="mx-auto mt-6 inline-flex min-h-11 items-center gap-2 px-3 text-body font-semibold text-ink-3 hover:text-ink-2"
      >
        <LogOut size={18} aria-hidden="true" className="rtl:rotate-180" />
        {t('auth.signOut')}
      </button>
    </AuthShell>
  )
}
