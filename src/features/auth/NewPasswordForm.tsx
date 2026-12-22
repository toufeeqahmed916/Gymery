import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { PasswordField } from '@/components/ui/input'
import { errorMessage } from '@/lib/errors'
import { supabase } from '@/lib/supabase'
import { FormError } from './AuthShell'
import { newPasswordSchema, type NewPasswordValues } from './schemas'
import { homePath, refreshAuthState } from './session'

/** Sets a new password for the signed-in user, clears must_change_password, goes home. */
/** `onDone` (Settings): stay on the page; otherwise go to the signed-in home. */
export function NewPasswordForm({ onDone }: { onDone?: () => void } = {}) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [formError, setFormError] = useState<string | null>(null)
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<NewPasswordValues>({ resolver: zodResolver(newPasswordSchema) })

  const onSubmit = async ({ password }: NewPasswordValues) => {
    setFormError(null)
    const { error } = await supabase.auth.updateUser({ password })
    if (error) {
      setFormError(errorMessage(error))
      return
    }
    const { error: flagError } = await supabase.rpc('rpc_password_changed')
    if (flagError) console.error(flagError)
    toast.success(t('auth.passwordSaved'))
    const state = await refreshAuthState()
    if (onDone) onDone()
    else void navigate(homePath(state), { replace: true })
  }

  return (
    <form
      noValidate
      onSubmit={(e) => void handleSubmit(onSubmit)(e)}
      className="flex flex-col gap-4"
    >
      <FormError message={formError} />
      <PasswordField
        label={t('auth.newPassword')}
        autoComplete="new-password"
        dir="ltr"
        error={errors.password?.message && t(errors.password.message as never)}
        {...register('password')}
      />
      <PasswordField
        label={t('auth.confirmPassword')}
        autoComplete="new-password"
        dir="ltr"
        error={errors.confirm?.message && t(errors.confirm.message as never)}
        {...register('confirm')}
      />
      <Button type="submit" size="lg" block disabled={isSubmitting} className="mt-2">
        {t('auth.savePassword')}
      </Button>
    </form>
  )
}
