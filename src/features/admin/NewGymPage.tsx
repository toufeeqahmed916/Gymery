import { zodResolver } from '@hookform/resolvers/zod'
import { addDays, format } from 'date-fns'
import { useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { toast } from 'sonner'
import { PageHeader } from '@/components/layout/PageHeader'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { FormError } from '@/features/auth/AuthShell'
import { functionErrorMessage } from '@/lib/errors'
import { todayPK } from '@/lib/format'
import { useCreateGym, type Credentials } from './api'
import { CredentialsSheet, LogoPicker } from './components'
import { GymFields } from './GymFields'
import { newGymSchema, type NewGymValues } from './schemas'

/** §2 onboarding step 4–6: gym + owner login with a temporary password. */
export default function NewGymPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const createGym = useCreateGym()
  const [logo, setLogo] = useState<File | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [created, setCreated] = useState<(Credentials & { gym_id: string }) | null>(null)

  const form = useForm<NewGymValues>({
    resolver: zodResolver(newGymSchema),
    defaultValues: {
      gym_name: '',
      slug: '',
      city: '',
      address: '',
      gym_phone: '',
      owner_name: '',
      owner_email: '',
      owner_phone: '',
      plan_tier: 'starter',
      subscription_end: format(addDays(new Date(`${todayPK()}T00:00:00`), 30), 'yyyy-MM-dd'),
    },
  })

  const gymName = useWatch({ control: form.control, name: 'gym_name' })

  const onSubmit = async (values: NewGymValues) => {
    setFormError(null)
    try {
      const result = await createGym.mutateAsync({ values, logo })
      if (result.logoFailed) toast.warning(t('admin.created.logoFailed'))
      setCreated(result)
    } catch (err) {
      console.error(err)
      setFormError(functionErrorMessage(err))
    }
  }

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-5">
      <PageHeader title={t('admin.newGym')} onBack={() => void navigate('/admin')} />
      <Card className="p-5 sm:p-6">
        <form
          noValidate
          onSubmit={(e) => void form.handleSubmit(onSubmit)(e)}
          className="flex flex-col gap-6"
        >
          <GymFields
            form={form}
            mode="create"
            logo={
              <LogoPicker
                name={gymName}
                file={logo}
                onChange={setLogo}
                disabled={createGym.isPending}
              />
            }
          />
          <FormError message={formError} />
          <Button type="submit" size="lg" block disabled={createGym.isPending}>
            {createGym.isPending ? t('admin.form.creating') : t('admin.form.create')}
          </Button>
        </form>
      </Card>

      <CredentialsSheet
        kind="created"
        credentials={created}
        onClose={() => {
          const id = created?.gym_id
          setCreated(null)
          void navigate(id ? `/admin/gyms/${id}` : '/admin', { replace: true })
        }}
      />
    </div>
  )
}
