import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { PageHeader } from '@/components/layout/PageHeader'
import { useOwnerGym } from '@/features/app/owner'
import { FormError } from '@/features/auth/AuthShell'
import { usePlans } from '@/features/plans/api'
import { ImportStep } from '@/features/setup/ImportStep'
import { errorMessage } from '@/lib/errors'

/** Members → Import: the paper register or Excel list, any time. */
export default function ImportPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { gym, readOnly } = useOwnerGym()
  const plans = usePlans(gym.id)
  const back = () => void navigate('/app/members')

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-5">
      <PageHeader
        title={t('setup.import.pageTitle')}
        subtitle={t('setup.import.pageHint')}
        onBack={back}
      />
      {readOnly ? (
        <p className="text-body text-ink-3">{t('app.readOnlyHint')}</p>
      ) : plans.data ? (
        <ImportStep gymId={gym.id} plans={plans.data} onDone={back} />
      ) : plans.isLoadingError ? (
        <FormError message={errorMessage(plans.error)} />
      ) : (
        <p className="text-body text-ink-3">{t('common.loading')}</p>
      )}
    </div>
  )
}
