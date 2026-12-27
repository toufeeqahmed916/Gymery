import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { FormProvider, useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { useNavigate, useParams } from 'react-router'
import { PageHeader } from '@/components/layout/PageHeader'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { toLocalPhone } from '@/features/app/fields'
import { FormError } from '@/features/auth/AuthShell'
import { errorMessage } from '@/lib/errors'
import type { ClientRequestRow } from '@/types/database'
import { useAdminGyms, useClientRequests, useSaveClient } from './api'
import { DealFields } from './DealFields'
import { FormSection, GymFields } from './GymFields'
import { clientSchema, monthsPeriod, PAYMENT_METHODS, type ClientValues } from './schemas'

/** Add client, or edit one that is still waiting. Saving never creates a login: Approve does. */
export default function ClientFormPage() {
  const { t } = useTranslation()
  const { requestId } = useParams()
  const requests = useClientRequests()
  const request = requests.data?.find((r) => r.id === requestId)

  if (!requestId) return <ClientForm />
  if (requests.isPending)
    return <p className="py-10 text-center text-ink-3">{t('common.loading')}</p>
  if (!request || request.status === 'approved')
    return <p className="py-10 text-center text-ink-3">{t('admin.requests.notFound')}</p>
  return <ClientForm key={request.id} request={request} />
}

function ClientForm({ request }: { request?: ClientRequestRow }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const save = useSaveClient(request?.id)
  const gyms = useAdminGyms()
  const [formError, setFormError] = useState<string | null>(null)
  const back = () => void navigate('/admin?tab=requests')

  const form = useForm<ClientValues>({
    resolver: zodResolver(clientSchema),
    defaultValues: {
      gym_name: request?.gym_name ?? '',
      city: request?.city ?? '',
      address: request?.address ?? '',
      gym_phone: toLocalPhone(request?.gym_phone ?? null),
      owner_name: request?.owner_name ?? '',
      owner_email: request?.owner_email ?? '',
      owner_phone: toLocalPhone(request?.owner_phone ?? null),
      period: request ? monthsPeriod(request.fee_months) : '1',
      amount: request ? String(request.fee_amount) : '',
      method: PAYMENT_METHODS.find((m) => m === request?.method) ?? 'cash',
      note: request?.note ?? '',
    },
  })

  const onSubmit = async (values: ClientValues) => {
    setFormError(null)
    if (gyms.data?.some((g) => g.owner_email.toLowerCase() === values.owner_email)) {
      form.setError('owner_email', { message: 'errors.emailTaken' }, { shouldFocus: true })
      return
    }
    try {
      const id = await save.mutateAsync(values)
      void navigate(`/admin?tab=requests&open=${id}`, { replace: true })
    } catch (err) {
      console.error(err)
      setFormError(errorMessage(err))
    }
  }

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-5">
      <PageHeader
        title={t(request ? 'admin.editClient' : 'admin.addClient')}
        subtitle={t('admin.addClientHint')}
        onBack={back}
      />
      <Card className="p-5 sm:p-6">
        <FormProvider {...form}>
          <form
            noValidate
            onSubmit={(e) => void form.handleSubmit(onSubmit)(e)}
            className="flex flex-col gap-8"
          >
            <GymFields />
            <FormSection title={t('admin.deal.title')}>
              <DealFields />
            </FormSection>
            <FormError message={formError} />
            <Button type="submit" size="lg" block disabled={save.isPending}>
              {t(save.isPending ? 'common.loading' : 'admin.saveClient')}
            </Button>
          </form>
        </FormProvider>
      </Card>
    </div>
  )
}
