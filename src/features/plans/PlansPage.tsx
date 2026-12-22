import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { PageHeader } from '@/components/layout/PageHeader'
import { useOwnerGym } from '@/features/app/owner'
import { PlanList } from './PlanList'

/** §7.2.15 Membership plans. */
export default function PlansPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { gym, readOnly } = useOwnerGym()
  return (
    <>
      <PageHeader
        title={t('plans.title')}
        subtitle={t('plans.subtitle')}
        onBack={() => void navigate('/app/more')}
      />
      <PlanList gymId={gym.id} readOnly={readOnly} />
    </>
  )
}
