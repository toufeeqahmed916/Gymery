import { zodResolver } from '@hookform/resolvers/zod'
import { ArrowRight, Store } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'
import { BrandMark } from '@/components/brand/Logo'
import { IconChip } from '@/components/shared/Avatar'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Field, PasswordField } from '@/components/ui/input'
import { errorMessage } from '@/lib/errors'
import { AuthShell, FormError } from './AuthShell'
import { loginSchema, type LoginValues } from './schemas'

// supabase-js (57 KB) loads behind the form, so the sign-in page itself opens fast (§12).
const loadAuth = () => Promise.all([import('@/lib/supabase'), import('./session')])

export default function LoginPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [formError, setFormError] = useState<string | null>(null)
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginValues>({ resolver: zodResolver(loginSchema) })

  useEffect(() => void loadAuth().catch(() => {}), [])

  const onSubmit = async (values: LoginValues) => {
    setFormError(null)
    try {
      const [{ supabase }, { homePath, refreshAuthState }] = await loadAuth()
      const { error } = await supabase.auth.signInWithPassword(values)
      if (error) {
        setFormError(errorMessage(error))
        return
      }
      const state = await refreshAuthState()
      void navigate(homePath(state), { replace: true })
    } catch (err) {
      console.error(err)
      setFormError(errorMessage(err))
    }
  }

  return (
    <AuthShell top={<span />}>
      <div className="flex flex-col items-center gap-3 text-center">
        <BrandMark size={64} />
        <h1 lang="en" className="font-brand text-display-lg font-bold text-ink">
          Gymery
        </h1>
        <p className="text-title font-medium text-ink-2">{t('app.tagline')}</p>
      </div>

      <form
        noValidate
        onSubmit={(e) => void handleSubmit(onSubmit)(e)}
        className="mt-8 flex flex-col gap-4"
      >
        <FormError message={formError} />
        <Field
          label={t('auth.email')}
          type="email"
          autoComplete="email"
          inputMode="email"
          dir="ltr"
          error={errors.email?.message && t(errors.email.message as never)}
          {...register('email')}
        />
        <div className="relative">
          <PasswordField
            label={t('auth.password')}
            autoComplete="current-password"
            dir="ltr"
            error={errors.password?.message && t(errors.password.message as never)}
            {...register('password')}
          />
          <Link
            to="/forgot"
            className="absolute end-0 top-0 -mt-1 inline-flex min-h-8 items-center px-1 text-caption font-semibold text-accent-strong"
          >
            {t('auth.forgot')}
          </Link>
        </div>
        <Button type="submit" size="lg" block disabled={isSubmitting} className="mt-2">
          {isSubmitting ? t('auth.signingIn') : t('auth.signIn')}
        </Button>
      </form>

      <Card className="mt-8 flex flex-wrap items-center gap-3 p-4">
        <IconChip icon={Store} />
        <div className="min-w-0 flex-1 basis-40">
          <p className="text-title text-ink">{t('auth.newOwnerTitle')}</p>
          <p className="text-caption text-ink-3">{t('auth.newOwnerBody')}</p>
        </div>
        <Link
          to="/get-access"
          className="btn-3d btn-3d-secondary inline-flex h-11 shrink-0 grow items-center justify-center gap-1.5 rounded-control px-4 text-body font-semibold min-[400px]:grow-0"
        >
          {t('auth.getAccess')}
          <ArrowRight size={16} aria-hidden="true" className="rtl:rotate-180" />
        </Link>
      </Card>
    </AuthShell>
  )
}
