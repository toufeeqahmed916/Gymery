import { zodResolver } from '@hookform/resolvers/zod'
import { MailCheck } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'
import { PageHeader } from '@/components/layout/PageHeader'
import { EmptyState } from '@/components/shared/Misc'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/input'
import { errorMessage } from '@/lib/errors'
import { supabase } from '@/lib/supabase'
import { AuthShell, FormError } from './AuthShell'
import { forgotSchema, type ForgotValues } from './schemas'

export default function ForgotPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [sentTo, setSentTo] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ForgotValues>({ resolver: zodResolver(forgotSchema) })

  const onSubmit = async ({ email }: ForgotValues) => {
    setFormError(null)
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/reset`,
    })
    // Same answer whether or not the email exists (no account probing).
    if (error && (error.status === 429 || !navigator.onLine)) {
      setFormError(errorMessage(error))
      return
    }
    setSentTo(email)
  }

  return (
    <AuthShell>
      <PageHeader title={t('auth.forgotTitle')} onBack={() => void navigate('/login')} />
      {sentTo ? (
        <EmptyState
          icon={MailCheck}
          title={t('auth.linkSentTitle')}
          body={t('auth.linkSentBody', { email: sentTo })}
          className="mt-8"
          action={
            <Link
              to="/login"
              className="btn-3d btn-3d-secondary inline-flex h-11 items-center rounded-control px-5 text-body font-semibold"
            >
              {t('auth.backToSignIn')}
            </Link>
          }
        />
      ) : (
        <form
          noValidate
          onSubmit={(e) => void handleSubmit(onSubmit)(e)}
          className="mt-6 flex flex-col gap-4"
        >
          <p className="text-body text-ink-2">{t('auth.forgotBody')}</p>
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
          <Button type="submit" size="lg" block disabled={isSubmitting} className="mt-2">
            {t('auth.sendLink')}
          </Button>
        </form>
      )}
    </AuthShell>
  )
}
