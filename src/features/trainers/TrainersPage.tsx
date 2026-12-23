import { Dumbbell, Pencil, Phone, Plus, UserRoundCog } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate, useSearchParams } from 'react-router'
import { toast } from 'sonner'
import { PageHeader } from '@/components/layout/PageHeader'
import { Avatar } from '@/components/shared/Avatar'
import { EmptyState } from '@/components/shared/Misc'
import { SegmentedControl } from '@/components/shared/SegmentedControl'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Sheet } from '@/components/ui/dialog'
import { Field } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { toLocalPhone } from '@/features/app/fields'
import { useOwnerGym } from '@/features/app/owner'
import { FormError } from '@/features/auth/AuthShell'
import { periodRange } from '@/features/insights/api'
import { cn } from '@/lib/cn'
import { errorMessage } from '@/lib/errors'
import { dotJoin, formatDate, formatRs, toStoragePhonePK, todayPK } from '@/lib/format'
import {
  useAllTrainers,
  usePtPackages,
  useSavePtPackage,
  useSaveTrainer,
  useTrainerStats,
} from './api'

type Trainer = NonNullable<ReturnType<typeof useAllTrainers>['data']>[number]
type PtPackage = NonNullable<ReturnType<typeof usePtPackages>['data']>[number]
type Tab = 'trainers' | 'packages'

const digits = (v: string, max = 9) => v.replace(/\D/g, '').slice(0, max)

/** §7.2.14 Trainers (names only, never logins) and PT packages. */
export default function TrainersPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const tab: Tab = params.get('tab') === 'packages' ? 'packages' : 'trainers'
  const { readOnly } = useOwnerGym()
  const [editTrainer, setEditTrainer] = useState<Trainer | 'new' | null>(null)
  const [editPackage, setEditPackage] = useState<PtPackage | 'new' | null>(null)

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
      <PageHeader
        title={t('trainers.title')}
        onBack={() => void navigate('/app/more')}
        action={
          !readOnly && (
            <Button
              size="sm"
              onClick={() => (tab === 'trainers' ? setEditTrainer('new') : setEditPackage('new'))}
            >
              <Plus size={16} aria-hidden="true" />
              {tab === 'trainers' ? t('trainers.add') : t('trainers.addPackage')}
            </Button>
          )
        }
      />
      <SegmentedControl
        label={t('trainers.title')}
        value={tab}
        onChange={(v) => setParams({ tab: v }, { replace: true })}
        options={[
          { value: 'trainers', label: t('trainers.tabs.trainers') },
          { value: 'packages', label: t('trainers.tabs.packages') },
        ]}
      />
      {tab === 'trainers' ? (
        <TrainerList onEdit={setEditTrainer} />
      ) : (
        <PackageList onEdit={setEditPackage} />
      )}
      {editTrainer && (
        <TrainerSheet
          trainer={editTrainer === 'new' ? null : editTrainer}
          onClose={() => setEditTrainer(null)}
        />
      )}
      {editPackage && (
        <PackageSheet
          pkg={editPackage === 'new' ? null : editPackage}
          onClose={() => setEditPackage(null)}
        />
      )}
    </div>
  )
}

function TrainerList({ onEdit }: { onEdit: (t: Trainer | 'new') => void }) {
  const { t } = useTranslation()
  const { gym, settings, readOnly } = useOwnerGym()
  const trainers = useAllTrainers(gym.id)
  const range = periodRange('month', todayPK())
  const stats = useTrainerStats(gym.id, range.from, range.to)
  const g = settings.digit_grouping

  if (trainers.isPending) return <p className="text-body text-ink-3">{t('common.loading')}</p>
  if (trainers.isLoadingError) return <FormError message={errorMessage(trainers.error)} />
  if (trainers.data.length === 0)
    return (
      <Card>
        <EmptyState
          icon={UserRoundCog}
          title={t('trainers.empty')}
          body={t('trainers.emptyBody')}
          action={
            !readOnly ? (
              <Button onClick={() => onEdit('new')}>
                <Plus size={18} aria-hidden="true" />
                {t('trainers.add')}
              </Button>
            ) : undefined
          }
        />
      </Card>
    )

  return (
    <>
      <p className="px-1 text-caption text-ink-3">
        {t('trainers.statsFor', { month: formatDate(range.from, 'MMMM') })}
      </p>
      <ul className="flex flex-col gap-3">
        {trainers.data.map((tr) => {
          const s = stats.data?.[tr.id]
          return (
            <li key={tr.id}>
              <Card
                className={cn('flex flex-col gap-3 p-4', !tr.active && 'bg-surface-2 shadow-none')}
              >
                <div className="flex items-center gap-3">
                  <Avatar name={tr.name} />
                  <div className="min-w-0 flex-1">
                    <p dir="auto" className="truncate text-title text-ink">
                      {tr.name}
                    </p>
                    <p className="text-caption text-ink-3">
                      {dotJoin(
                        tr.active
                          ? t('trainers.commission', { pct: tr.commission_pct })
                          : t('plans.off'),
                        tr.salary > 0 &&
                          t('trainers.salaryShort', { amount: formatRs(tr.salary, g) }),
                      )}
                    </p>
                  </div>
                  {tr.phone && (
                    <a
                      href={`tel:${tr.phone}`}
                      aria-label={t('trainers.call', { name: tr.name })}
                      className="grid size-11 place-items-center rounded-full text-ink-2 hover:bg-surface-2"
                    >
                      <Phone size={18} aria-hidden="true" />
                    </a>
                  )}
                  {!readOnly && (
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => onEdit(tr)}
                      aria-label={t('common.edit')}
                    >
                      <Pencil size={16} aria-hidden="true" />
                    </Button>
                  )}
                </div>
                <dl className="grid grid-cols-2 gap-x-2 gap-y-3 rounded-tile bg-surface-2 p-3 text-center min-[420px]:grid-cols-4">
                  {(
                    [
                      ['members', String(s?.members ?? 0)],
                      ['sessions', String(s?.sessions ?? 0)],
                      ['ptRevenue', formatRs(Number(s?.pt_revenue ?? 0), g)],
                      ['commissionDue', formatRs(Number(s?.commission ?? 0), g)],
                    ] as const
                  ).map(([k, v]) => (
                    <div key={k} className="min-w-0">
                      <dt className="truncate text-[11px] text-ink-3">
                        {t(`trainers.stats.${k}`)}
                      </dt>
                      <dd className="truncate text-body font-semibold text-ink num">{v}</dd>
                    </div>
                  ))}
                </dl>
              </Card>
            </li>
          )
        })}
      </ul>
    </>
  )
}

function TrainerSheet({ trainer, onClose }: { trainer: Trainer | null; onClose: () => void }) {
  const { t } = useTranslation()
  const { gym } = useOwnerGym()
  const save = useSaveTrainer(gym.id)
  const [name, setName] = useState(trainer?.name ?? '')
  const [phone, setPhone] = useState(toLocalPhone(trainer?.phone ?? null))
  const [salary, setSalary] = useState(trainer?.salary ? String(trainer.salary) : '')
  const [pct, setPct] = useState(trainer ? String(trainer.commission_pct) : '0')
  const [active, setActive] = useState(trainer?.active ?? true)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)

  const submit = () => {
    const e: Record<string, string> = {}
    const p = phone.trim() ? toStoragePhonePK(phone) : null
    if (name.trim().length < 2) e.name = t('form.nameShort')
    if (phone.trim() && !p) e.phone = t('form.phoneInvalid')
    if (!/^\d{1,3}(\.\d{1,2})?$/.test(pct.trim()) || Number(pct) > 100)
      e.pct = t('trainers.pctInvalid')
    setErrors(e)
    if (Object.keys(e).length) return
    setFormError(null)
    save.mutate(
      {
        id: trainer?.id,
        values: {
          name: name.trim(),
          phone: p,
          salary: salary ? Number(salary) : 0,
          commission_pct: Number(pct),
          active,
        },
      },
      {
        onSuccess: () => {
          toast.success(t('settings.saved'))
          onClose()
        },
        onError: (err) => setFormError(errorMessage(err)),
      },
    )
  }

  return (
    <Sheet open onClose={onClose} title={trainer ? t('trainers.edit') : t('trainers.add')}>
      <div className="flex flex-col gap-4">
        <Field
          label={t('trainers.form.name')}
          value={name}
          error={errors.name}
          onChange={(e) => setName(e.target.value)}
        />
        <Field
          label={`${t('trainers.form.phone')} (${t('common.optional')})`}
          inputMode="tel"
          dir="ltr"
          placeholder="03XXXXXXXXX"
          value={phone}
          error={errors.phone}
          onChange={(e) => setPhone(e.target.value)}
        />
        <div className="grid grid-cols-2 gap-3">
          <Field
            label={t('trainers.form.salary')}
            inputMode="numeric"
            trailing={<span className="text-caption">Rs</span>}
            value={salary}
            onChange={(e) => setSalary(digits(e.target.value))}
          />
          <Field
            label={t('trainers.form.commission')}
            inputMode="decimal"
            trailing={<span className="text-caption">%</span>}
            value={pct}
            error={errors.pct}
            onChange={(e) => setPct(e.target.value.replace(/[^\d.]/g, '').slice(0, 6))}
          />
        </div>
        <p className="text-caption text-ink-3">{t('trainers.form.hint')}</p>
        {trainer && (
          <div className="flex items-center justify-between gap-3">
            <span className="text-title text-ink">{t('trainers.form.active')}</span>
            <Switch checked={active} onChange={setActive} label={t('trainers.form.active')} />
          </div>
        )}
        {formError && <FormError message={formError} />}
        <Button size="lg" block disabled={save.isPending} onClick={submit}>
          {save.isPending ? t('settings.saving') : t('common.save')}
        </Button>
      </div>
    </Sheet>
  )
}

function PackageList({ onEdit }: { onEdit: (p: PtPackage | 'new') => void }) {
  const { t } = useTranslation()
  const { gym, settings, readOnly } = useOwnerGym()
  const packages = usePtPackages(gym.id)

  if (packages.isPending) return <p className="text-body text-ink-3">{t('common.loading')}</p>
  if (packages.isLoadingError) return <FormError message={errorMessage(packages.error)} />
  if (packages.data.length === 0)
    return (
      <Card>
        <EmptyState
          icon={Dumbbell}
          title={t('trainers.noPackages')}
          body={t('trainers.noPackagesBody')}
          action={
            !readOnly ? (
              <Button onClick={() => onEdit('new')}>
                <Plus size={18} aria-hidden="true" />
                {t('trainers.addPackage')}
              </Button>
            ) : undefined
          }
        />
      </Card>
    )

  return (
    <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
      {packages.data.map((p) => (
        <li key={p.id}>
          <Card
            className={cn('flex items-center gap-3 p-4', !p.active && 'bg-surface-2 shadow-none')}
          >
            <span className="grid size-11 shrink-0 place-items-center rounded-full bg-primary-soft text-accent-strong">
              <Dumbbell size={20} aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <p dir="auto" className="line-clamp-2 text-title break-words text-ink">
                {p.name}
              </p>
              <p className="text-caption text-ink-3">
                {dotJoin(
                  t('trainers.packageLine', { sessions: p.sessions, days: p.validity_days }),
                  !p.active && t('plans.off'),
                )}
              </p>
            </div>
            <p className="font-brand text-h2 font-bold text-ink num">
              {formatRs(p.price, settings.digit_grouping)}
            </p>
            {!readOnly && (
              <Button
                variant="ghost"
                size="icon"
                onClick={() => onEdit(p)}
                aria-label={t('common.edit')}
              >
                <Pencil size={16} aria-hidden="true" />
              </Button>
            )}
          </Card>
        </li>
      ))}
    </ul>
  )
}

function PackageSheet({ pkg, onClose }: { pkg: PtPackage | null; onClose: () => void }) {
  const { t } = useTranslation()
  const { gym } = useOwnerGym()
  const save = useSavePtPackage(gym.id)
  const [name, setName] = useState(pkg?.name ?? '')
  const [sessions, setSessions] = useState(pkg ? String(pkg.sessions) : '12')
  const [price, setPrice] = useState(pkg ? String(pkg.price) : '')
  const [days, setDays] = useState(pkg ? String(pkg.validity_days) : '30')
  const [active, setActive] = useState(pkg?.active ?? true)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)

  const submit = () => {
    const e: Record<string, string> = {}
    if (name.trim().length < 2) e.name = t('form.nameShort')
    if (!(Number(sessions) > 0)) e.sessions = t('form.numberInvalid')
    if (price === '') e.price = t('form.amountInvalid')
    if (!(Number(days) > 0)) e.days = t('form.numberInvalid')
    setErrors(e)
    if (Object.keys(e).length) return
    setFormError(null)
    save.mutate(
      {
        id: pkg?.id,
        values: {
          name: name.trim(),
          sessions: Number(sessions),
          price: Number(price),
          validity_days: Number(days),
          active,
        },
      },
      {
        onSuccess: () => {
          toast.success(t('settings.saved'))
          onClose()
        },
        onError: (err) => setFormError(errorMessage(err)),
      },
    )
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={pkg ? t('trainers.editPackage') : t('trainers.addPackage')}
    >
      <div className="flex flex-col gap-4">
        <Field
          label={t('trainers.form.packageName')}
          placeholder={t('trainers.form.packagePlaceholder')}
          value={name}
          error={errors.name}
          onChange={(e) => setName(e.target.value)}
        />
        <div className="grid grid-cols-3 gap-3">
          <Field
            label={t('trainers.form.sessions')}
            inputMode="numeric"
            value={sessions}
            error={errors.sessions}
            onChange={(e) => setSessions(digits(e.target.value, 3))}
          />
          <Field
            label={t('trainers.form.price')}
            inputMode="numeric"
            value={price}
            error={errors.price}
            onChange={(e) => setPrice(digits(e.target.value))}
          />
          <Field
            label={t('trainers.form.validity')}
            inputMode="numeric"
            value={days}
            error={errors.days}
            onChange={(e) => setDays(digits(e.target.value, 3))}
          />
        </div>
        {pkg && (
          <div className="flex items-center justify-between gap-3">
            <span className="text-title text-ink">{t('trainers.form.active')}</span>
            <Switch checked={active} onChange={setActive} label={t('trainers.form.active')} />
          </div>
        )}
        {formError && <FormError message={formError} />}
        <Button size="lg" block disabled={save.isPending} onClick={submit}>
          {save.isPending ? t('settings.saving') : t('common.save')}
        </Button>
      </div>
    </Sheet>
  )
}
