import {
  Building2,
  CalendarCheck,
  Download,
  ImageUp,
  KeyRound,
  LogOut,
  MessageSquareText,
  Palette,
  ReceiptText,
  Save,
  type LucideIcon,
} from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate, useSearchParams } from 'react-router'
import { toast } from 'sonner'
import { PageHeader } from '@/components/layout/PageHeader'
import { Avatar } from '@/components/shared/Avatar'
import { LanguageToggle } from '@/components/shared/LanguageToggle'
import { SegmentedControl } from '@/components/shared/SegmentedControl'
import { ThemeToggle } from '@/components/shared/ThemeToggle'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Sheet } from '@/components/ui/dialog'
import { Field, TextAreaField } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { toLocalPhone } from '@/features/app/fields'
import { feeLabel } from '@/features/app/fee'
import { useOwnerGym } from '@/features/app/owner'
import { gymAccess, isLifetime } from '@/features/auth/access'
import { FormError } from '@/features/auth/AuthShell'
import { NewPasswordForm } from '@/features/auth/NewPasswordForm'
import { signOut } from '@/features/auth/session'
import { useTemplates } from '@/features/members/api'
import { cn } from '@/lib/cn'
import { SALES_WHATSAPP } from '@/lib/env'
import { errorMessage } from '@/lib/errors'
import { formatDate, formatRs, todayPK, toStoragePhonePK } from '@/lib/format'
import { openWhatsApp } from '@/lib/whatsapp'
import type { GymSettings } from '@/types/database'
import {
  exportGymData,
  readTimings,
  usePlatformPayments,
  useSaveTemplate,
  useUpdateGym,
  useUploadLogo,
} from './api'

const SECTIONS = ['profile', 'receipts', 'reminders', 'templates', 'display', 'account'] as const
type Section = (typeof SECTIONS)[number]

/** Settings (§7.2.16). Each card saves on its own. */
export default function SettingsPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const jump = params.get('section')

  // ?section=templates (from Messages) scrolls straight to that card
  useEffect(() => {
    if (!jump) return
    const el = document.getElementById(`settings-${jump}`)
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [jump])

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-5">
      <PageHeader title={t('nav.settings')} onBack={() => void navigate('/app/more')} />
      <ProfileCard />
      <ReceiptsCard />
      <RemindersCard />
      <TemplatesCard />
      <DisplayCard />
      <SubscriptionCard />
      <AccountCard />
      <p className="text-center text-caption text-ink-3">{t('app.poweredBy')}</p>
    </div>
  )
}

function SettingsCard({
  id,
  icon: Icon,
  title,
  hint,
  children,
}: {
  id: Section | 'subscription'
  icon: LucideIcon
  title: string
  hint?: string
  children: ReactNode
}) {
  return (
    <Card id={`settings-${id}`} className="flex scroll-mt-6 flex-col gap-4">
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary-soft text-accent-strong">
          <Icon size={19} aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h2 className="font-display text-h2 text-ink">{title}</h2>
          {hint && <p className="text-caption text-ink-3">{hint}</p>}
        </div>
      </div>
      {children}
    </Card>
  )
}

function SaveRow({
  pending,
  disabled,
  onSave,
  error,
}: {
  pending: boolean
  disabled?: boolean
  onSave: () => void
  error?: string | null
}) {
  const { t } = useTranslation()
  return (
    <>
      {error && <FormError message={error} />}
      <Button size="lg" block disabled={pending || disabled} onClick={onSave}>
        <Save size={18} aria-hidden="true" />
        {pending ? t('settings.saving') : t('common.save')}
      </Button>
    </>
  )
}

const saved = (message: string) => toast.success(message)

// ---------------------------------------------------------------- gym profile

function ProfileCard() {
  const { t } = useTranslation()
  const { gym, readOnly } = useOwnerGym()
  const update = useUpdateGym(gym.id)
  const logo = useUploadLogo(gym.id)
  const fileInput = useRef<HTMLInputElement>(null)
  const timings = readTimings(gym.timings)
  const [name, setName] = useState(gym.name)
  const [city, setCity] = useState(gym.city ?? '')
  const [address, setAddress] = useState(gym.address ?? '')
  const [phone, setPhone] = useState(toLocalPhone(gym.phone))
  const [whatsapp, setWhatsapp] = useState(toLocalPhone(gym.whatsapp_phone))
  const [open, setOpen] = useState(timings?.open ?? '')
  const [close, setClose] = useState(timings?.close ?? '')
  const [off, setOff] = useState<number[]>(gym.weekly_off ?? [])
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)

  const save = () => {
    const e: Record<string, string> = {}
    const p = phone.trim() ? toStoragePhonePK(phone) : null
    const w = whatsapp.trim() ? toStoragePhonePK(whatsapp) : null
    if (name.trim().length < 2) e.name = t('form.required')
    if (phone.trim() && !p) e.phone = t('form.phoneInvalid')
    if (whatsapp.trim() && !w) e.whatsapp = t('form.phoneInvalid')
    if (!!open !== !!close) e.timings = t('settings.profile.timingsBoth')
    setErrors(e)
    if (Object.keys(e).length) return
    setFormError(null)
    update.mutate(
      {
        name: name.trim(),
        city: city.trim() || null,
        address: address.trim() || null,
        phone: p,
        whatsapp_phone: w,
        timings: open && close ? { open, close } : {},
        weekly_off: [...off].sort(),
      },
      {
        onSuccess: () => saved(t('settings.saved')),
        onError: (err) => setFormError(errorMessage(err)),
      },
    )
  }

  return (
    <SettingsCard id="profile" icon={Building2} title={t('settings.profile.title')}>
      <div className="flex items-center gap-4">
        <Avatar name={gym.name} src={gym.logo_url} size={64} className="rounded-2xl" />
        <div className="flex min-w-0 flex-col items-start gap-1">
          <Button
            variant="secondary"
            size="md"
            disabled={readOnly || logo.isPending}
            onClick={() => fileInput.current?.click()}
          >
            <ImageUp size={17} aria-hidden="true" />
            {logo.isPending ? t('settings.saving') : t('settings.profile.changeLogo')}
          </Button>
          <p className="text-caption text-ink-3">{t('settings.profile.logoHint')}</p>
        </div>
        <input
          ref={fileInput}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0]
            e.target.value = ''
            if (file)
              logo.mutate(file, {
                onSuccess: () => saved(t('settings.saved')),
                onError: (err) => toast.error(errorMessage(err)),
              })
          }}
        />
      </div>
      <Field
        label={t('settings.profile.name')}
        value={name}
        error={errors.name}
        onChange={(e) => setName(e.target.value)}
      />
      <div className="grid grid-cols-2 gap-3">
        <Field
          label={t('settings.profile.city')}
          value={city}
          onChange={(e) => setCity(e.target.value)}
        />
        <Field
          label={t('settings.profile.phone')}
          inputMode="tel"
          dir="ltr"
          placeholder="03XXXXXXXXX"
          value={phone}
          error={errors.phone}
          onChange={(e) => setPhone(e.target.value)}
        />
      </div>
      <Field
        label={t('settings.profile.address')}
        value={address}
        onChange={(e) => setAddress(e.target.value)}
      />
      <Field
        label={t('setup.settings.whatsapp')}
        hint={t('setup.settings.whatsappHint')}
        inputMode="tel"
        dir="ltr"
        placeholder="03XXXXXXXXX"
        value={whatsapp}
        error={errors.whatsapp}
        onChange={(e) => setWhatsapp(e.target.value)}
      />
      <div className="grid grid-cols-2 gap-3">
        <Field
          label={t('settings.profile.opens')}
          type="time"
          value={open}
          onChange={(e) => setOpen(e.target.value)}
        />
        <Field
          label={t('settings.profile.closes')}
          type="time"
          value={close}
          error={errors.timings}
          onChange={(e) => setClose(e.target.value)}
        />
      </div>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1.5 text-caption text-ink-2">
          {t('settings.profile.weeklyOff')}
        </legend>
        <div className="flex flex-wrap gap-2">
          {[0, 1, 2, 3, 4, 5, 6].map((d) => {
            const on = off.includes(d)
            return (
              <button
                key={d}
                type="button"
                aria-pressed={on}
                onClick={() => setOff(on ? off.filter((x) => x !== d) : [...off, d])}
                className={cn(
                  'min-h-11 min-w-12 rounded-full px-3 text-caption font-semibold ring-1 transition-colors',
                  on
                    ? 'bg-brand-50 text-brand-900 ring-brand-900 dark:bg-primary-soft dark:text-ink'
                    : 'bg-surface-2 text-ink-2 ring-transparent',
                )}
              >
                {t(`settings.days.${d}` as 'settings.days.0')}
              </button>
            )
          })}
        </div>
        <p className="text-caption text-ink-3">{t('settings.profile.weeklyOffHint')}</p>
      </fieldset>
      {!readOnly && <SaveRow pending={update.isPending} onSave={save} error={formError} />}
    </SettingsCard>
  )
}

// ---------------------------------------------------------------- receipts

function ReceiptsCard() {
  const { t } = useTranslation()
  const { gym, readOnly } = useOwnerGym()
  const update = useUpdateGym(gym.id)
  const [prefix, setPrefix] = useState(gym.receipt_prefix)
  const [footer, setFooter] = useState(gym.receipt_footer ?? '')
  const [error, setError] = useState<string | undefined>()
  const [formError, setFormError] = useState<string | null>(null)

  const save = () => {
    const p = prefix.trim().toUpperCase()
    if (!/^[A-Z0-9]{2,6}$/.test(p)) {
      setError(t('settings.receipts.prefixInvalid'))
      return
    }
    setError(undefined)
    setFormError(null)
    update.mutate(
      { receipt_prefix: p, receipt_footer: footer.trim() || null },
      {
        onSuccess: () => saved(t('settings.saved')),
        onError: (err) => setFormError(errorMessage(err)),
      },
    )
  }

  return (
    <SettingsCard id="receipts" icon={ReceiptText} title={t('settings.receipts.title')}>
      <Field
        label={t('settings.receipts.prefix')}
        hint={t('settings.receipts.prefixHint', {
          example: `${prefix.trim().toUpperCase() || 'GYM'}-${todayPK().slice(0, 4)}-0042`,
        })}
        dir="ltr"
        maxLength={6}
        autoCapitalize="characters"
        value={prefix}
        error={error}
        onChange={(e) => setPrefix(e.target.value.toUpperCase())}
      />
      <TextAreaField
        label={t('settings.receipts.footer')}
        placeholder={t('settings.receipts.footerPlaceholder')}
        rows={2}
        maxLength={160}
        value={footer}
        onChange={(e) => setFooter(e.target.value)}
      />
      {!readOnly && <SaveRow pending={update.isPending} onSave={save} error={formError} />}
    </SettingsCard>
  )
}

// ---------------------------------------------------------------- reminders + payment accounts

function RemindersCard() {
  const { t } = useTranslation()
  const { gym, settings, readOnly } = useOwnerGym()
  const update = useUpdateGym(gym.id)
  const [accounts, setAccounts] = useState(settings.payment_accounts)
  const [reward, setReward] = useState(settings.referral_reward)
  const [expiring, setExpiring] = useState(String(settings.expiring_days))
  const [inactive, setInactive] = useState(String(settings.inactive_days))
  const [reminders, setReminders] = useState(settings.reminder_days.join(', '))
  const [block, setBlock] = useState(settings.block_expired_checkin)
  const [language, setLanguage] = useState<GymSettings['language']>(settings.language)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)

  const save = () => {
    const e: Record<string, string> = {}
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
    const next: GymSettings = {
      ...settings,
      payment_accounts: accounts.trim(),
      referral_reward: reward.trim(),
      expiring_days: days(expiring) ?? 7,
      inactive_days: days(inactive) ?? 7,
      reminder_days: [...new Set(list as number[])].sort((a, b) => b - a),
      block_expired_checkin: block,
      language,
    }
    update.mutate(
      { settings: next },
      {
        onSuccess: () => saved(t('settings.saved')),
        onError: (err) => setFormError(errorMessage(err)),
      },
    )
  }

  return (
    <SettingsCard
      id="reminders"
      icon={CalendarCheck}
      title={t('settings.reminders.title')}
      hint={t('settings.reminders.hint')}
    >
      <TextAreaField
        label={t('setup.settings.accounts')}
        hint={t('setup.settings.accountsHint')}
        placeholder={t('setup.settings.accountsPlaceholder')}
        rows={3}
        value={accounts}
        onChange={(e) => setAccounts(e.target.value)}
      />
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
      <Field
        label={t('settings.referralReward')}
        hint={t('settings.referralRewardHint')}
        placeholder={t('settings.referralRewardPlaceholder')}
        maxLength={120}
        value={reward}
        onChange={(e) => setReward(e.target.value)}
      />
      <div className="flex flex-col gap-1.5">
        <span className="text-caption text-ink-2">{t('settings.reminders.language')}</span>
        <SegmentedControl
          label={t('settings.reminders.language')}
          value={language}
          onChange={setLanguage}
          options={[
            { value: 'en', label: t('lang.en') },
            { value: 'ur', label: t('lang.ur') },
          ]}
        />
      </div>
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-body font-semibold text-ink">{t('setup.settings.block')}</p>
          <p className="text-caption text-ink-3">{t('setup.settings.blockHint')}</p>
        </div>
        <Switch
          checked={block}
          onChange={setBlock}
          label={t('setup.settings.block')}
          disabled={readOnly}
        />
      </div>
      {!readOnly && <SaveRow pending={update.isPending} onSave={save} error={formError} />}
    </SettingsCard>
  )
}

// ---------------------------------------------------------------- message templates

const TEMPLATE_KEYS = [
  'renewal',
  'overdue',
  'due_fee',
  'inactive',
  'win_back',
  'birthday',
  'welcome',
  'receipt',
] as const

function TemplatesCard() {
  const { t } = useTranslation()
  const { gym, settings, readOnly } = useOwnerGym()
  const templates = useTemplates(gym.id)
  const [language, setLanguage] = useState<'en' | 'ur'>(settings.language)

  return (
    <SettingsCard
      id="templates"
      icon={MessageSquareText}
      title={t('settings.templates.title')}
      hint={t('settings.templates.hint')}
    >
      <SegmentedControl
        label={t('settings.templates.title')}
        value={language}
        onChange={setLanguage}
        options={[
          { value: 'en', label: t('lang.en') },
          { value: 'ur', label: t('lang.ur') },
        ]}
      />
      <p dir="ltr" className="rounded-tile bg-surface-2 px-3.5 py-2.5 text-caption text-ink-2">
        {t('settings.templates.vars')}{' '}
        <span className="font-mono">
          {
            '{member_name} {gym_name} {plan} {end_date} {days_left} {amount} {balance} {payment_accounts} {trainer_name} {receipt_no} {card_link}'
          }
        </span>
      </p>
      {templates.isPending && <p className="text-body text-ink-3">{t('common.loading')}</p>}
      {templates.data &&
        TEMPLATE_KEYS.map((key) => {
          const tpl = templates.data.find((x) => x.key === key && x.language === language)
          return (
            <TemplateEditor
              // remount when switching language so the text box shows that version
              key={`${key}-${language}-${tpl?.updated_at ?? 'new'}`}
              gymId={gym.id}
              templateKey={key}
              language={language}
              id={tpl?.id}
              initial={tpl?.body ?? ''}
              readOnly={readOnly}
            />
          )
        })}
    </SettingsCard>
  )
}

function TemplateEditor({
  gymId,
  templateKey,
  language,
  id,
  initial,
  readOnly,
}: {
  gymId: string
  templateKey: (typeof TEMPLATE_KEYS)[number]
  language: 'en' | 'ur'
  id: string | undefined
  initial: string
  readOnly: boolean
}) {
  const { t } = useTranslation()
  const save = useSaveTemplate(gymId)
  const [body, setBody] = useState(initial)
  const changed = body.trim() !== initial.trim()

  return (
    <div className="flex flex-col gap-2 border-t border-border pt-4">
      <TextAreaField
        label={t(`messages.reasons.${templateKey}`)}
        dir={language === 'ur' ? 'rtl' : 'ltr'}
        lang={language}
        rows={4}
        readOnly={readOnly}
        value={body}
        onChange={(e) => setBody(e.target.value)}
      />
      {!readOnly && changed && (
        <div className="flex gap-2 self-end">
          <Button variant="ghost" size="sm" onClick={() => setBody(initial)}>
            {t('common.cancel')}
          </Button>
          <Button
            size="sm"
            disabled={save.isPending || body.trim().length < 5}
            onClick={() =>
              save.mutate(
                { id, key: templateKey, language, body: body.trim() },
                {
                  onSuccess: () => saved(t('settings.saved')),
                  onError: (err) => toast.error(errorMessage(err)),
                },
              )
            }
          >
            {t('common.save')}
          </Button>
        </div>
      )}
    </div>
  )
}

// ---------------------------------------------------------------- display

function DisplayCard() {
  const { t } = useTranslation()
  const { gym, settings, readOnly } = useOwnerGym()
  const update = useUpdateGym(gym.id)

  return (
    <SettingsCard id="display" icon={Palette} title={t('settings.display.title')}>
      <div className="flex flex-col gap-1.5">
        <span className="text-caption text-ink-2">{t('settings.display.grouping')}</span>
        <SegmentedControl
          label={t('settings.display.grouping')}
          value={settings.digit_grouping}
          onChange={(v) => {
            if (readOnly) return
            update.mutate(
              { settings: { ...settings, digit_grouping: v } },
              { onError: (err) => toast.error(errorMessage(err)) },
            )
          }}
          options={[
            { value: 'lakh', label: t('settings.display.lakh') },
            { value: 'international', label: t('settings.display.international') },
          ]}
        />
        <p className="text-caption text-ink-3 num">
          {t('settings.display.example', { amount: formatRs(248600, settings.digit_grouping) })}
        </p>
      </div>
      <div className="flex items-center justify-between gap-3">
        <span className="text-title text-ink">{t('common.language')}</span>
        <LanguageToggle />
      </div>
      <div className="flex items-center justify-between gap-3">
        <span className="text-title text-ink">{t('common.theme')}</span>
        <ThemeToggle />
      </div>
    </SettingsCard>
  )
}

// ---------------------------------------------------------------- subscription + export

function SubscriptionCard() {
  const { t } = useTranslation()
  const { gym, isAdmin } = useOwnerGym()
  const access = gymAccess(gym)
  const lifetime = isLifetime(gym.subscription_end)
  const history = usePlatformPayments(gym.id)
  const [exporting, setExporting] = useState(false)

  const status =
    access.kind === 'suspended'
      ? t('settings.subscription.suspended')
      : access.kind === 'demo'
        ? t('subscription.demo')
        : access.kind === 'read_only'
          ? t('settings.subscription.readOnly')
          : lifetime
            ? t('settings.subscription.lifetime')
            : t('settings.subscription.active', { count: access.daysToEnd })

  const exportAll = async () => {
    setExporting(true)
    try {
      await exportGymData(gym, t)
    } catch (err) {
      console.error(err)
      toast.error(errorMessage(err))
    } finally {
      setExporting(false)
    }
  }

  return (
    <SettingsCard
      id="subscription"
      icon={isAdmin ? Download : CalendarCheck}
      title={t(isAdmin ? 'settings.export.title' : 'settings.subscription.title')}
    >
      {!isAdmin && (
        <>
          <dl className="grid grid-cols-2 gap-3">
            <div className="rounded-tile bg-surface-2 p-3">
              <dt className="text-caption text-ink-3">{t('settings.subscription.fee')}</dt>
              <dd className="text-title text-ink">{feeLabel(t, gym) ?? '—'}</dd>
            </div>
            <div className="rounded-tile bg-surface-2 p-3">
              <dt className="text-caption text-ink-3">{t('settings.subscription.ends')}</dt>
              <dd className="text-title text-ink num">
                {lifetime ? t('settings.subscription.noEnd') : formatDate(gym.subscription_end)}
              </dd>
            </div>
          </dl>
          <p
            className={cn(
              'text-body font-medium',
              access.kind === 'active' || access.kind === 'demo' ? 'text-ink-2' : 'text-danger',
            )}
          >
            {status}
          </p>
        </>
      )}
      {history.data && history.data.length > 0 && (
        <ul className="flex flex-col divide-y divide-border">
          {history.data.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-3 py-2 text-body">
              <span className="text-ink-2 num">
                {isLifetime(p.period_to)
                  ? formatDate(p.period_from, 'd MMM yy')
                  : `${formatDate(p.period_from, 'd MMM yy')} – ${formatDate(p.period_to, 'd MMM yy')}`}
              </span>
              <span className="font-semibold text-ink num">{formatRs(p.amount)}</span>
            </li>
          ))}
        </ul>
      )}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {SALES_WHATSAPP && !isAdmin && (
          <Button
            variant="whatsapp"
            size="lg"
            onClick={() =>
              openWhatsApp(
                SALES_WHATSAPP,
                t('subscription.waMessage', {
                  gym: gym.name,
                  interpolation: { escapeValue: false },
                }),
              )
            }
          >
            {t('subscription.contact')}
          </Button>
        )}
        <Button variant="secondary" size="lg" disabled={exporting} onClick={() => void exportAll()}>
          <Download size={18} aria-hidden="true" />
          {exporting ? t('qr.making') : t('settings.export.button')}
        </Button>
      </div>
      <p className="text-caption text-ink-3">{t('settings.export.hint')}</p>
    </SettingsCard>
  )
}

// ---------------------------------------------------------------- account

function AccountCard() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { gym } = useOwnerGym()
  const [pwOpen, setPwOpen] = useState(false)

  return (
    <SettingsCard id="account" icon={KeyRound} title={t('settings.account.title')}>
      {!gym.is_demo && (
        <Button variant="secondary" size="lg" onClick={() => setPwOpen(true)}>
          <KeyRound size={18} aria-hidden="true" />
          {t('settings.account.changePassword')}
        </Button>
      )}
      <button
        type="button"
        onClick={() => void signOut().then(() => navigate('/login', { replace: true }))}
        className="btn-3d btn-3d-secondary inline-flex h-[52px] items-center justify-center gap-2 rounded-control text-title font-semibold text-danger"
      >
        <LogOut size={18} aria-hidden="true" className="rtl:rotate-180" />
        {t('auth.signOut')}
      </button>
      <Sheet
        open={pwOpen}
        onClose={() => setPwOpen(false)}
        title={t('settings.account.changePassword')}
      >
        {pwOpen && <NewPasswordForm onDone={() => setPwOpen(false)} />}
      </Sheet>
    </SettingsCard>
  )
}
