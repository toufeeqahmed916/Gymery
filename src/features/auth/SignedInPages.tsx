import { LogOut, MessageCircle, Rocket, Store, Unlink } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useLoaderData, useNavigate } from 'react-router'
import { Logo } from '@/components/brand/Logo'
import { SubscriptionBanner } from '@/components/layout/SubscriptionBanner'
import { Avatar } from '@/components/shared/Avatar'
import { LanguageToggle } from '@/components/shared/LanguageToggle'
import { EmptyState } from '@/components/shared/Misc'
import { SALES_WHATSAPP } from '@/lib/env'
import { openWhatsApp } from '@/lib/whatsapp'
import { signOut, type ownerLoader, type setupLoader } from './session'

// Temporary owner screens until the owner app (Phase 4) replaces them.
// They prove the guards: owner → /setup until setup_done, then /app.

function SignedInShell({
  gymName,
  logoUrl,
  children,
}: {
  gymName?: string
  logoUrl?: string | null
  children: React.ReactNode
}) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  return (
    <div className="min-h-dvh bg-bg">
      <header className="mx-auto flex max-w-2xl items-center gap-3 px-5 pt-4">
        {gymName ? (
          <span className="flex min-w-0 items-center gap-2.5">
            <Avatar name={gymName} src={logoUrl} size={36} className="rounded-xl" />
            <span className="truncate font-display text-h2 text-ink">{gymName}</span>
          </span>
        ) : (
          <Logo size={32} />
        )}
        <div className="ms-auto flex items-center gap-2">
          <LanguageToggle />
          <button
            type="button"
            onClick={() => void signOut().then(() => navigate('/login', { replace: true }))}
            aria-label={t('auth.signOut')}
            className="btn-3d btn-3d-secondary grid size-11 place-items-center rounded-full"
          >
            <LogOut size={18} aria-hidden="true" className="rtl:rotate-180" />
          </button>
        </div>
      </header>
      <main className="mx-auto flex max-w-2xl flex-col gap-5 px-5 pt-6 pb-16">{children}</main>
    </div>
  )
}

export function OwnerHomePage() {
  const { t } = useTranslation()
  const { gym } = useLoaderData<typeof ownerLoader>()
  return (
    <SignedInShell gymName={gym.name} logoUrl={gym.logo_url}>
      <SubscriptionBanner gym={gym} />
      <EmptyState
        icon={Store}
        title={t('owner.readyTitle', { gym: gym.name })}
        body={t('owner.readyBody')}
      />
    </SignedInShell>
  )
}

export function SetupPage() {
  const { t } = useTranslation()
  const { gym } = useLoaderData<typeof setupLoader>()
  return (
    <SignedInShell gymName={gym.name} logoUrl={gym.logo_url}>
      <SubscriptionBanner gym={gym} />
      <EmptyState
        icon={Rocket}
        title={t('owner.setupTitle', { gym: gym.name })}
        body={t('owner.setupBody')}
      />
    </SignedInShell>
  )
}

export function NoGymPage() {
  const { t } = useTranslation()
  return (
    <SignedInShell>
      <EmptyState
        icon={Unlink}
        title={t('auth.noGymTitle')}
        body={t('auth.noGymBody')}
        action={
          SALES_WHATSAPP ? (
            <button
              type="button"
              onClick={() => openWhatsApp(SALES_WHATSAPP, t('getAccess.waMessage'))}
              className="btn-3d btn-3d-whatsapp inline-flex h-11 items-center gap-2 rounded-control px-5 text-body font-semibold"
            >
              <MessageCircle size={18} aria-hidden="true" />
              {t('subscription.contact')}
            </button>
          ) : undefined
        }
      />
    </SignedInShell>
  )
}
