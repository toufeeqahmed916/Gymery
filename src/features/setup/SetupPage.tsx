import { LogOut, PartyPopper } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { SubscriptionBanner } from '@/components/layout/SubscriptionBanner'
import { Avatar } from '@/components/shared/Avatar'
import { LanguageToggle } from '@/components/shared/LanguageToggle'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Field, TextAreaField } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { toLocalPhone } from '@/features/app/fields'
import { useOwnerGym } from '@/features/app/owner'
import { FormError } from '@/features/auth/AuthShell'
import { signOut } from '@/features/auth/session'
import { usePlans } from '@/features/plans/api'
import { PlanList } from '@/features/plans/PlanList'
import { cn } from '@/lib/cn'
import { errorMessage } from '@/lib/errors'
import { toStoragePhonePK } from '@/lib/format'
import { useFinishSetup } from './api'
import { ImportStep } from './ImportStep'

const STEPS = ['plans', 'members', 'settings'] as const
type Step = (typeof STEPS)[number] | 'done'

/**
 * First-login setup (§2 step 7, §7.2.1). Plans come first so imported members
 * can be matched to the right plan.
 */
export default function SetupPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { gym, readOnly } = useOwnerGym()
  const plans = usePlans(gym.id)
  const [step, setStep] = useState<Step>('plans')
  const index = STEPS.indexOf(step as (typeof STEPS)[number])

  return (
    <div className="min-h-dvh bg-bg">
      <header className="mx-auto flex max-w-2xl items-center gap-3 px-5 pt-4">
        <Avatar name={gym.name} src={gym.logo_url} size={36} className="rounded-xl" />
        <span
          dir="auto"
          className="line-clamp-2 min-w-0 flex-1 font-display text-title font-semibold break-words text-ink"
        >
          {gym.name}
        </span>
        <LanguageToggle />
        <button
          type="button"
          onClick={() => void signOut().then(() => navigate('/login', { replace: true }))}
          aria-label={t('auth.signOut')}
          className="btn-3d btn-3d-secondary grid size-11 place-items-center rounded-full"
        >
          <LogOut size={18} aria-hidden="true" className="rtl:rotate-180" />
        </button>
      </header>

      <main className="mx-auto flex max-w-2xl flex-col gap-5 px-5 pt-6 pb-16">
        <SubscriptionBanner gym={gym} />
        {step !== 'done' && (
          <div className="flex flex-col gap-3">
            <p className="text-caption font-semibold text-accent-strong">
              {t('setup.stepOf', { step: index + 1, total: STEPS.length })}
            </p>
            <h1 className="font-display text-h1 text-ink">{t(`setup.${step}.title`)}</h1>
            <p className="text-body text-ink-2">{t(`setup.${step}.body`)}</p>
            <div className="grid grid-cols-3 gap-1.5" aria-hidden="true">
              {STEPS.map((s, i) => (
                <span
                  key={s}
                  className={cn('h-1.5 rounded-full', i <= index ? 'bg-primary' : 'bg-surface-2')}
                />
              ))}
            </div>
          </div>
        )}

        {step === 'plans' && (
          <>
            <PlanList gymId={gym.id} readOnly={readOnly} />
            <Button
              size="lg"
              block
              disabled={!plans.data?.some((p) => p.active)}
              onClick={() => setStep('members')}
            >
              {t('setup.plans.next')}
            </Button>
          </>
        )}

        {step === 'members' && plans.data && (
          <ImportStep
            gymId={gym.id}
            plans={plans.data}
            onBack={() => setStep('plans')}
            onNext={() => setStep('settings')}
          />
        )}

        {step === 'settings' && (
          <SettingsStep onBack={() => setStep('members')} onDone={() => setStep('done')} />
        )}

        {step === 'done' && (
          <Card className="flex flex-col items-center gap-4 py-10 text-center">
            <span className="btn-3d-primary grid size-16 place-items-center rounded-[20px] text-white">
              <PartyPopper size={30} aria-hidden="true" />
            </span>
            <h1 className="font-display text-h1 text-ink">{t('setup.done.title')}</h1>
            <p className="max-w-sm text-body text-ink-2">{t('setup.done.body')}</p>
            <Button size="lg" onClick={() => void navigate('/app', { replace: true })}>
              {t('setup.done.go')}
            </Button>
          </Card>
        )}
      </main>
    </div>
  )
}

function SettingsStep({ onBack, onDone }: { onBack: () => void; onDone: () => void }) {
  const { t } = useTranslation()
  const { gym, settings } = useOwnerGym()
  const finish = useFinishSetup(gym.id)
  const [whatsapp, setWhatsapp] = useState(toLocalPhone(gym.whatsapp_phone ?? gym.phone))
  const [accounts, setAccounts] = useState(settings.payment_accounts)
  const [expiring, setExpiring] = useState(String(settings.expiring_days))
  const [inactive, setInactive] = useState(String(settings.inactive_days))
  const [reminders, setReminders] = useState(settings.reminder_days.join(', '))
  const [block, setBlock] = useState(settings.block_expired_checkin)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)

  const submit = () => {
    const e: Record<string, string> = {}
    const phone = whatsapp.trim() ? toStoragePhonePK(whatsapp) : null
    if (whatsapp.trim() && !phone) e.whatsapp = t('form.phoneInvalid')
    const days = (v: string) => (/^\d{1,2}$/.test(v.trim()) && Number(v) > 0 ? Number(v) : null)
    if (!days(expiring)) e.expiring = t('form.numberInvalid')
    if (!days(inactive)) e.inactive = t('form.numberInvalid')
    const list = reminders
      .split(/[,\s،]+/)
      .filter(Boolean)
      .map((v) => days(v))
    if (list.length === 0 || list.some((v) => v === null))
      e.reminders = t('setup.settings.remindersInvalid')
    setErrors(e)
    if (Object.keys(e).length) return
    setFormError(null)
    finish.mutate(
      {
        whatsappPhone: phone,
        settings: {
          ...settings,
          payment_accounts: accounts.trim(),
          expiring_days: days(expiring) ?? 7,
          inactive_days: days(inactive) ?? 7,
          reminder_days: [...new Set(list as number[])].sort((a, b) => b - a),
          block_expired_checkin: block,
        },
      },
      { onSuccess: onDone, onError: (err) => setFormError(errorMessage(err)) },
    )
  }

  return (
    <>
      <Card className="flex flex-col gap-4">
        <Field
          label={t('setup.settings.whatsapp')}
          inputMode="tel"
          dir="ltr"
          placeholder="03XXXXXXXXX"
          hint={t('setup.settings.whatsappHint')}
          error={errors.whatsapp}
          value={whatsapp}
          onChange={(e) => setWhatsapp(e.target.value)}
        />
        <TextAreaField
          label={t('setup.settings.accounts')}
          hint={t('setup.settings.accountsHint')}
          placeholder={t('setup.settings.accountsPlaceholder')}
          rows={4}
          value={accounts}
          onChange={(e) => setAccounts(e.target.value)}
        />
      </Card>
      <Card className="flex flex-col gap-4">
        <div className="grid grid-cols-2 gap-3">
          <Field
            label={t('setup.settings.expiring')}
            inputMode="numeric"
            error={errors.expiring}
            value={expiring}
            onChange={(e) => setExpiring(e.target.value)}
          />
          <Field
            label={t('setup.settings.inactive')}
            inputMode="numeric"
            error={errors.inactive}
            value={inactive}
            onChange={(e) => setInactive(e.target.value)}
          />
        </div>
        <Field
          label={t('setup.settings.reminders')}
          hint={t('setup.settings.remindersHint')}
          inputMode="numeric"
          error={errors.reminders}
          value={reminders}
          onChange={(e) => setReminders(e.target.value)}
        />
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-body font-semibold text-ink">{t('setup.settings.block')}</p>
            <p className="text-caption text-ink-3">{t('setup.settings.blockHint')}</p>
          </div>
          <Switch checked={block} onChange={setBlock} label={t('setup.settings.block')} />
        </div>
      </Card>
      {formError && <FormError message={formError} />}
      <div className="grid grid-cols-2 gap-3">
        <Button variant="secondary" size="lg" onClick={onBack}>
          {t('common.back')}
        </Button>
        <Button size="lg" disabled={finish.isPending} onClick={submit}>
          {t('setup.settings.finish')}
        </Button>
      </div>
    </>
  )
}
