import { useTranslation } from 'react-i18next'
import { useNavigate, useSearchParams } from 'react-router'
import { PageHeader } from '@/components/layout/PageHeader'
import { SegmentedControl } from '@/components/shared/SegmentedControl'
import { useOwnerGym } from '@/features/app/owner'
import { AddonList } from './AddonList'
import { PlanList } from './PlanList'

type Tab = 'plans' | 'addons'

/** §7.2.15 Membership plans and add-ons. */
export default function PlansPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const tab: Tab = params.get('tab') === 'addons' ? 'addons' : 'plans'
  const { gym, readOnly } = useOwnerGym()
  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={t('plans.title')}
        subtitle={t('plans.subtitle')}
        onBack={() => void navigate('/app/more')}
      />
      <SegmentedControl
        label={t('plans.title')}
        value={tab}
        onChange={(v) => setParams({ tab: v }, { replace: true })}
        options={[
          { value: 'plans', label: t('addons.tabs.plans') },
          { value: 'addons', label: t('addons.title') },
        ]}
      />
      {tab === 'plans' ? <PlanList gymId={gym.id} readOnly={readOnly} /> : <AddonList />}
    </div>
  )
}
