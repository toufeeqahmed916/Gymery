import {
  Apple,
  Camera,
  Dumbbell,
  Minus,
  Pencil,
  Plus,
  Ruler,
  Trash2,
  X,
  Undo2,
  type LucideIcon,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { toast } from 'sonner'
import { TrendChart } from '@/components/shared/TrendChart'
import { Button } from '@/components/ui/button'
import { Card, SectionHeader } from '@/components/ui/card'
import { ConfirmSheet, Sheet } from '@/components/ui/dialog'
import { Field, SelectField, TextAreaField } from '@/components/ui/input'
import { useOwnerGym } from '@/features/app/owner'
import { FormError } from '@/features/auth/AuthShell'
import { usePhotoUrls, useTrainers } from '@/features/members/api'
import { cn } from '@/lib/cn'
import { errorMessage } from '@/lib/errors'
import { dotJoin, formatDate, formatRs, todayPK } from '@/lib/format'
import type { MeasurementRow, PlanBlock } from '@/types/database'
import {
  readBlocks,
  useAddMeasurement,
  useDeleteMeasurement,
  useMarkSession,
  useMeasurements,
  useMemberPlans,
  useMemberPt,
  usePtPackages,
  useRemovePlan,
  useSaveDiet,
  useSaveWorkout,
  useSellPt,
  useUndoSession,
  type MeasurementValues,
} from './api'

type Member = { id: string; full_name: string; trainer_id: string | null; active: boolean }

/** Member profile: PT packages, workout + diet plan, measurements (§7.2.4, §7.2.14). */
export function MemberTraining({ member }: { member: Member }) {
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <PtCard member={member} />
      <PlansCard member={member} />
      <MeasurementsCard member={member} className="lg:col-span-2" />
    </div>
  )
}

function CardTitle({
  icon: Icon,
  title,
  action,
}: {
  icon: LucideIcon
  title: string
  action?: ReactNode
}) {
  return (
    <div className="flex items-center gap-2">
      <Icon size={18} aria-hidden="true" className="text-accent-strong" />
      <SectionHeader title={title} className="flex-1" action={action} />
    </div>
  )
}

// ---------------------------------------------------------------- PT

function PtCard({ member }: { member: Member }) {
  const { t } = useTranslation()
  const { gym, settings, readOnly } = useOwnerGym()
  const sales = useMemberPt(gym.id, member.id)
  const mark = useMarkSession(gym.id, member.id)
  const undo = useUndoSession(gym.id, member.id)
  const [selling, setSelling] = useState(false)
  const today = todayPK()
  const canWrite = !readOnly && member.active

  return (
    <Card className="flex flex-col gap-3">
      <CardTitle
        icon={Dumbbell}
        title={t('pt.title')}
        action={
          canWrite && (
            <Button variant="secondary" size="sm" onClick={() => setSelling(true)}>
              <Plus size={14} aria-hidden="true" />
              {t('pt.sell')}
            </Button>
          )
        }
      />
      {sales.isPending && <p className="text-body text-ink-3">{t('common.loading')}</p>}
      {sales.isLoadingError && <p className="text-body text-danger">{t('errors.generic')}</p>}
      {sales.data?.length === 0 && <p className="text-body text-ink-3">{t('pt.none')}</p>}
      <ul className="flex flex-col gap-3">
        {sales.data?.map((s) => {
          const left = s.sessions_total - s.sessions_used
          const expired = !!s.end_date && s.end_date < today
          const last = [...s.pt_sessions].sort((a, b) =>
            b.session_at.localeCompare(a.session_at),
          )[0]
          return (
            <li
              key={s.id}
              className={cn(
                'rounded-tile bg-surface-2 p-3',
                (expired || left === 0) && 'opacity-70',
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p dir="auto" className="truncate text-title text-ink">
                    {s.pt_packages?.name ?? t('pt.title')}
                  </p>
                  <p className="text-caption text-ink-3">
                    {dotJoin(
                      s.trainers?.name,
                      s.end_date && t('pt.validTill', { date: formatDate(s.end_date, 'd MMM') }),
                      formatRs(Number(s.price), settings.digit_grouping),
                    )}
                  </p>
                </div>
                <p className="shrink-0 text-end">
                  <span className="font-brand text-h2 font-bold text-ink num">{left}</span>
                  <span className="block text-[11px] text-ink-3">{t('pt.left')}</span>
                </p>
              </div>
              <div
                className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface"
                aria-hidden="true"
              >
                <div
                  className="h-full rounded-full bg-accent-strong"
                  style={{ width: `${(s.sessions_used / s.sessions_total) * 100}%` }}
                />
              </div>
              <p className="mt-1 text-caption text-ink-3 num">
                {t('progress.sessions', { used: s.sessions_used, total: s.sessions_total })}
              </p>
              {canWrite && (
                <div className="mt-2 flex gap-2">
                  <Button
                    size="sm"
                    className="flex-1"
                    disabled={left === 0 || expired || mark.isPending}
                    onClick={() =>
                      mark.mutate(s.id, {
                        onSuccess: () => toast.success(t('pt.marked', { count: left - 1 })),
                        onError: (e) => toast.error(errorMessage(e)),
                      })
                    }
                  >
                    <Minus size={14} aria-hidden="true" />
                    {t('pt.markSession')}
                  </Button>
                  {last && (
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={undo.isPending}
                      onClick={() =>
                        undo.mutate(last.id, { onError: (e) => toast.error(errorMessage(e)) })
                      }
                    >
                      <Undo2 size={14} aria-hidden="true" />
                      {t('messages.undo')}
                    </Button>
                  )}
                </div>
              )}
            </li>
          )
        })}
      </ul>
      {selling && <SellPtSheet member={member} onClose={() => setSelling(false)} />}
    </Card>
  )
}

function SellPtSheet({ member, onClose }: { member: Member; onClose: () => void }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { gym, settings } = useOwnerGym()
  const packages = usePtPackages(gym.id)
  const trainers = useTrainers(gym.id)
  const sell = useSellPt(gym.id, member.id)
  const [saleId] = useState(() => crypto.randomUUID())
  const active = packages.data?.filter((p) => p.active) ?? []
  const [pkgId, setPkgId] = useState('')
  const pkg = active.find((p) => p.id === pkgId) ?? active[0]
  const [price, setPrice] = useState<string | null>(null)
  const [trainerId, setTrainerId] = useState(member.trainer_id ?? '')
  const [start, setStart] = useState(todayPK())
  const [formError, setFormError] = useState<string | null>(null)
  const shownPrice = price ?? (pkg ? String(pkg.price) : '')

  const submit = (collect: boolean) => {
    if (!pkg) return
    setFormError(null)
    sell.mutate(
      {
        id: saleId,
        packageId: pkg.id,
        trainerId: trainerId || null,
        price: Number(shownPrice || 0),
        startDate: start,
      },
      {
        onSuccess: (r) => {
          toast.success(t('pt.sold', { name: pkg.name }))
          onClose()
          if (collect && r.invoice_id) void navigate(`/app/fee?member=${member.id}`)
        },
        onError: (e) => setFormError(errorMessage(e)),
      },
    )
  }

  return (
    <Sheet open onClose={onClose} title={t('pt.sellTitle', { name: member.full_name })}>
      {packages.isPending ? (
        <p className="text-body text-ink-3">{t('common.loading')}</p>
      ) : active.length === 0 ? (
        <div className="flex flex-col gap-3">
          <p className="text-body text-ink-2">{t('pt.noPackages')}</p>
          <Button onClick={() => void navigate('/app/trainers?tab=packages')}>
            {t('trainers.addPackage')}
          </Button>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <SelectField
            label={t('pt.package')}
            value={pkg?.id ?? ''}
            onChange={(e) => {
              setPkgId(e.target.value)
              setPrice(null)
            }}
          >
            {active.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ·{' '}
                {t('trainers.packageLine', { sessions: p.sessions, days: p.validity_days })}
              </option>
            ))}
          </SelectField>
          <div className="grid grid-cols-2 gap-3">
            <Field
              label={t('trainers.form.price')}
              inputMode="numeric"
              trailing={<span className="text-caption">Rs</span>}
              value={shownPrice}
              onChange={(e) => setPrice(e.target.value.replace(/\D/g, '').slice(0, 9))}
            />
            <Field
              label={t('members.form.startDate')}
              type="date"
              value={start}
              onChange={(e) => setStart(e.target.value || todayPK())}
            />
          </div>
          {trainers.data && trainers.data.length > 0 && (
            <SelectField
              label={t('members.form.trainer')}
              value={trainerId}
              onChange={(e) => setTrainerId(e.target.value)}
            >
              <option value="">—</option>
              {trainers.data.map((tr) => (
                <option key={tr.id} value={tr.id}>
                  {tr.name}
                </option>
              ))}
            </SelectField>
          )}
          <p className="text-caption text-ink-3">{t('pt.duesHint')}</p>
          {formError && <FormError message={formError} />}
          <Button size="lg" block disabled={sell.isPending} onClick={() => submit(true)}>
            {t('pt.sellAndCollect', {
              amount: formatRs(Number(shownPrice || 0), settings.digit_grouping),
            })}
          </Button>
          <Button
            variant="secondary"
            size="md"
            disabled={sell.isPending}
            onClick={() => submit(false)}
          >
            {t('pt.sellOnly')}
          </Button>
        </div>
      )}
    </Sheet>
  )
}

// ---------------------------------------------------------------- workout + diet

function PlansCard({ member }: { member: Member }) {
  const { t } = useTranslation()
  const { gym, readOnly } = useOwnerGym()
  const plans = useMemberPlans(gym.id, member.id)
  const [editing, setEditing] = useState<'workout' | 'diet' | null>(null)
  const w = plans.data?.workout
  const d = plans.data?.diet
  const days = w ? readBlocks(w.days) : []

  const row = (
    kind: 'workout' | 'diet',
    icon: LucideIcon,
    title: string,
    name: string | undefined,
    line: string,
  ) => {
    const Icon = icon
    return (
      <div className="flex items-center gap-3 rounded-tile bg-surface-2 p-3">
        <Icon size={18} aria-hidden="true" className="shrink-0 text-ink-3" />
        <div className="min-w-0 flex-1">
          <p className="text-caption text-ink-3">{title}</p>
          <p dir="auto" className="truncate text-title text-ink">
            {name ?? t('plansTab.none')}
          </p>
          {name && <p className="truncate text-caption text-ink-2">{line}</p>}
        </div>
        {!readOnly && (
          <Button variant="ghost" size="sm" onClick={() => setEditing(kind)}>
            {name ? <Pencil size={14} aria-hidden="true" /> : <Plus size={14} aria-hidden="true" />}
            {name ? t('common.edit') : t('plansTab.add')}
          </Button>
        )}
      </div>
    )
  }

  return (
    <Card className="flex flex-col gap-3">
      <CardTitle icon={Apple} title={t('plansTab.title')} />
      {plans.isLoadingError && <p className="text-body text-danger">{t('errors.generic')}</p>}
      {row(
        'workout',
        Dumbbell,
        t('plansTab.workout'),
        w?.name,
        t('plansTab.days', { count: days.length }),
      )}
      {row(
        'diet',
        Apple,
        t('plansTab.diet'),
        d?.name,
        dotJoin(
          d?.calories ? t('plansTab.kcal', { value: d.calories }) : null,
          d?.protein ? t('plansTab.protein', { value: d.protein }) : null,
        ),
      )}
      <p className="text-caption text-ink-3">{t('plansTab.cardHint')}</p>
      {editing === 'workout' && (
        <WorkoutSheet member={member} plan={w ?? null} onClose={() => setEditing(null)} />
      )}
      {editing === 'diet' && (
        <DietSheet member={member} plan={d ?? null} onClose={() => setEditing(null)} />
      )}
    </Card>
  )
}

type BlockDraft = { title: string; text: string }
const toDrafts = (blocks: PlanBlock[]): BlockDraft[] =>
  blocks.map((b) => ({ title: b.title, text: b.items.join('\n') }))
const fromDrafts = (drafts: BlockDraft[]): PlanBlock[] =>
  drafts
    .map((d) => ({
      title: d.title.trim(),
      items: d.text
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean),
    }))
    .filter((b) => b.title || b.items.length)

/** Days (workout) or meals (diet): a title + one line per exercise / food. */
function BlocksEditor({
  blocks,
  onChange,
  titleLabel,
  itemsLabel,
  itemsPlaceholder,
  addLabel,
}: {
  blocks: BlockDraft[]
  onChange: (b: BlockDraft[]) => void
  titleLabel: (i: number) => string
  itemsLabel: string
  itemsPlaceholder: string
  addLabel: string
}) {
  const { t } = useTranslation()
  const set = (i: number, patch: Partial<BlockDraft>) =>
    onChange(blocks.map((b, j) => (j === i ? { ...b, ...patch } : b)))
  return (
    <div className="flex flex-col gap-3">
      {blocks.map((b, i) => (
        <div key={i} className="flex flex-col gap-2 rounded-tile border border-border p-3">
          <div className="flex items-end gap-2">
            <Field
              label={titleLabel(i)}
              value={b.title}
              className="flex-1"
              onChange={(e) => set(i, { title: e.target.value })}
            />
            <Button
              variant="ghost"
              size="icon"
              aria-label={t('plansTab.removeBlock')}
              onClick={() => onChange(blocks.filter((_, j) => j !== i))}
            >
              <Trash2 size={16} aria-hidden="true" />
            </Button>
          </div>
          <TextAreaField
            label={itemsLabel}
            placeholder={itemsPlaceholder}
            rows={4}
            value={b.text}
            onChange={(e) => set(i, { text: e.target.value })}
          />
        </div>
      ))}
      <Button
        variant="secondary"
        size="md"
        onClick={() => onChange([...blocks, { title: '', text: '' }])}
      >
        <Plus size={16} aria-hidden="true" />
        {addLabel}
      </Button>
    </div>
  )
}

function WorkoutSheet({
  member,
  plan,
  onClose,
}: {
  member: Member
  plan: { id: string; name: string; days: import('@/types/database').Json } | null
  onClose: () => void
}) {
  const { t } = useTranslation()
  const { gym } = useOwnerGym()
  const save = useSaveWorkout(gym.id, member.id)
  const remove = useRemovePlan(gym.id, member.id)
  const [name, setName] = useState(plan?.name ?? '')
  const [blocks, setBlocks] = useState<BlockDraft[]>(() =>
    plan ? toDrafts(readBlocks(plan.days)) : [{ title: t('plansTab.dayN', { n: 1 }), text: '' }],
  )
  const [error, setError] = useState<string | null>(null)

  const submit = () => {
    if (name.trim().length < 2) return setError(t('form.nameShort'))
    setError(null)
    save.mutate(
      { id: plan?.id, name: name.trim(), days: fromDrafts(blocks) },
      {
        onSuccess: () => {
          toast.success(t('settings.saved'))
          onClose()
        },
        onError: (e) => setError(errorMessage(e)),
      },
    )
  }

  return (
    <Sheet open onClose={onClose} title={t('plansTab.workout')}>
      <div className="flex flex-col gap-4">
        <Field
          label={t('plansTab.name')}
          placeholder={t('plansTab.workoutPlaceholder')}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <BlocksEditor
          blocks={blocks}
          onChange={setBlocks}
          titleLabel={(i) => t('plansTab.dayTitle', { n: i + 1 })}
          itemsLabel={t('plansTab.exercises')}
          itemsPlaceholder={t('plansTab.exercisesPlaceholder')}
          addLabel={t('plansTab.addDay')}
        />
        {error && <FormError message={error} />}
        <Button size="lg" block disabled={save.isPending} onClick={submit}>
          {t('common.save')}
        </Button>
        {plan && (
          <Button
            variant="ghost"
            size="md"
            className="text-danger"
            disabled={remove.isPending}
            onClick={() => remove.mutate({ kind: 'workout', id: plan.id }, { onSuccess: onClose })}
          >
            <Trash2 size={16} aria-hidden="true" />
            {t('plansTab.remove')}
          </Button>
        )}
      </div>
    </Sheet>
  )
}

function DietSheet({
  member,
  plan,
  onClose,
}: {
  member: Member
  plan: {
    id: string
    name: string
    calories: number | null
    protein: number | null
    carbs: number | null
    fat: number | null
    meals: import('@/types/database').Json
  } | null
  onClose: () => void
}) {
  const { t } = useTranslation()
  const { gym } = useOwnerGym()
  const save = useSaveDiet(gym.id, member.id)
  const remove = useRemovePlan(gym.id, member.id)
  const [name, setName] = useState(plan?.name ?? '')
  const [macros, setMacros] = useState({
    calories: plan?.calories ? String(plan.calories) : '',
    protein: plan?.protein ? String(plan.protein) : '',
    carbs: plan?.carbs ? String(plan.carbs) : '',
    fat: plan?.fat ? String(plan.fat) : '',
  })
  const [blocks, setBlocks] = useState<BlockDraft[]>(() =>
    plan
      ? toDrafts(readBlocks(plan.meals))
      : [
          { title: t('plansTab.breakfast'), text: '' },
          { title: t('plansTab.lunch'), text: '' },
          { title: t('plansTab.dinner'), text: '' },
        ],
  )
  const [error, setError] = useState<string | null>(null)
  const n = (v: string) => (v ? Number(v) : null)

  const submit = () => {
    if (name.trim().length < 2) return setError(t('form.nameShort'))
    setError(null)
    save.mutate(
      {
        id: plan?.id,
        name: name.trim(),
        calories: n(macros.calories),
        protein: n(macros.protein),
        carbs: n(macros.carbs),
        fat: n(macros.fat),
        meals: fromDrafts(blocks),
      },
      {
        onSuccess: () => {
          toast.success(t('settings.saved'))
          onClose()
        },
        onError: (e) => setError(errorMessage(e)),
      },
    )
  }

  return (
    <Sheet open onClose={onClose} title={t('plansTab.diet')}>
      <div className="flex flex-col gap-4">
        <Field
          label={t('plansTab.name')}
          placeholder={t('plansTab.dietPlaceholder')}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <div className="grid grid-cols-4 gap-2">
          {(['calories', 'protein', 'carbs', 'fat'] as const).map((k) => (
            <Field
              key={k}
              label={t(`plansTab.macros.${k}`)}
              inputMode="numeric"
              value={macros[k]}
              onChange={(e) =>
                setMacros({ ...macros, [k]: e.target.value.replace(/\D/g, '').slice(0, 5) })
              }
            />
          ))}
        </div>
        <BlocksEditor
          blocks={blocks}
          onChange={setBlocks}
          titleLabel={() => t('plansTab.mealTitle')}
          itemsLabel={t('plansTab.foods')}
          itemsPlaceholder={t('plansTab.foodsPlaceholder')}
          addLabel={t('plansTab.addMeal')}
        />
        {error && <FormError message={error} />}
        <Button size="lg" block disabled={save.isPending} onClick={submit}>
          {t('common.save')}
        </Button>
        {plan && (
          <Button
            variant="ghost"
            size="md"
            className="text-danger"
            disabled={remove.isPending}
            onClick={() => remove.mutate({ kind: 'diet', id: plan.id }, { onSuccess: onClose })}
          >
            <Trash2 size={16} aria-hidden="true" />
            {t('plansTab.remove')}
          </Button>
        )}
      </div>
    </Sheet>
  )
}

// ---------------------------------------------------------------- measurements

const FIELDS = ['weight_kg', 'body_fat', 'chest', 'waist', 'arms'] as const

/** Lowest and highest value a person can have (kg, %, inches): catches typing mistakes. */
const LIMITS: Record<(typeof FIELDS)[number], [number, number]> = {
  weight_kg: [20, 350],
  body_fat: [1, 75],
  chest: [15, 90],
  waist: [15, 90],
  arms: [4, 40],
}

function MeasurementsCard({ member, className }: { member: Member; className?: string }) {
  const { t } = useTranslation()
  const { gym, readOnly } = useOwnerGym()
  const list = useMeasurements(gym.id, member.id)
  const remove = useDeleteMeasurement(gym.id, member.id)
  const [adding, setAdding] = useState(false)
  const [deleting, setDeleting] = useState<MeasurementRow | null>(null)
  const [viewing, setViewing] = useState<string | null>(null)
  const rows = list.data ?? []
  const shown = rows.slice(0, 6)
  // Newest first; the oldest photo stays reachable for a before / after look.
  const withPhoto = rows.filter((m) => m.photo_url)
  const photoRows =
    withPhoto.length > 8 ? [...withPhoto.slice(0, 7), withPhoto[withPhoto.length - 1]!] : withPhoto
  const photos = usePhotoUrls(
    gym.id,
    photoRows.map((m) => m.photo_url),
  )
  const viewed = photoRows.find((m) => m.id === viewing)
  const viewedUrl = viewed?.photo_url ? photos.data?.[viewed.photo_url] : undefined
  const weights = [...rows].reverse().filter((m) => m.weight_kg !== null)

  return (
    <Card className={cn('flex flex-col gap-3', className)}>
      <CardTitle
        icon={Ruler}
        title={t('measure.title')}
        action={
          !readOnly && (
            <Button variant="secondary" size="sm" onClick={() => setAdding(true)}>
              <Plus size={14} aria-hidden="true" />
              {t('measure.add')}
            </Button>
          )
        }
      />
      {list.isPending && <p className="text-body text-ink-3">{t('common.loading')}</p>}
      {list.isLoadingError && <p className="text-body text-danger">{t('errors.generic')}</p>}
      {rows.length === 0 && list.data && (
        <p className="text-body text-ink-3">{t('measure.none')}</p>
      )}
      {rows.length > 0 && (
        <dl className="grid grid-cols-3 gap-2 sm:grid-cols-5">
          {FIELDS.map((f) => {
            // Last and first known value: an entry may hold only a photo or only the weight.
            const known = rows.filter((m) => m[f] !== null)
            const v = known[0]?.[f] ?? null
            const change =
              v !== null && known.length > 1
                ? Math.round((v - (known[known.length - 1]?.[f] ?? v)) * 10) / 10
                : null
            return (
              <div key={f} className="rounded-tile bg-surface-2 p-2.5 text-center">
                <dt className="text-[11px] text-ink-3">{t(`measure.fields.${f}`)}</dt>
                <dd className="text-title font-semibold text-ink num">{v ?? '–'}</dd>
                {change !== null && change !== 0 && (
                  <dd className="text-[11px] text-ink-3 num">
                    {change > 0 ? '+' : ''}
                    {change}
                  </dd>
                )}
              </div>
            )
          })}
        </dl>
      )}
      {weights.length >= 2 && (
        <TrendChart
          height={140}
          showPrevious={false}
          domain={['dataMin - 2', 'dataMax + 2']}
          formatValue={(v) => t('measure.kg', { value: v })}
          ariaLabel={t('measure.weightChart')}
          data={weights.map((m) => ({
            label: formatDate(m.measured_on, 'd MMM'),
            current: m.weight_kg,
          }))}
        />
      )}
      {photoRows.length > 0 && (
        <div className="flex flex-col gap-2">
          <p className="text-caption font-semibold text-ink-2">{t('measure.photos')}</p>
          <ul className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
            {photoRows.map((m) => {
              const url = m.photo_url ? photos.data?.[m.photo_url] : undefined
              const date = formatDate(m.measured_on, 'd MMM yy')
              return (
                <li key={m.id} className="shrink-0">
                  <button
                    type="button"
                    disabled={!url}
                    onClick={() => setViewing(m.id)}
                    aria-label={t('measure.openPhoto', { date })}
                    className="flex flex-col items-center gap-1 rounded-tile"
                  >
                    <span className="grid h-28 w-21 place-items-center overflow-hidden rounded-tile bg-surface-2 text-ink-3">
                      {url ? (
                        <img src={url} alt="" loading="lazy" className="size-full object-cover" />
                      ) : (
                        <Camera size={18} aria-hidden="true" />
                      )}
                    </span>
                    <span className="text-[11px] text-ink-3 num">{date}</span>
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
      )}
      {rows.length > 0 && (
        <ul className="flex flex-col divide-y divide-border">
          {shown.map((m) => (
            <li key={m.id} className="flex items-center gap-3 py-2 text-body">
              <span className="w-24 shrink-0 text-ink-2 num">
                {formatDate(m.measured_on, 'd MMM yy')}
              </span>
              <span className="min-w-0 flex-1 truncate text-ink num">
                {dotJoin(
                  ...FIELDS.filter((f) => m[f] !== null).map(
                    (f) => `${t(`measure.short.${f}`)} ${m[f]}`,
                  ),
                ) || t('measure.photo')}
              </span>
              {!readOnly && (
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={t('measure.delete')}
                  onClick={() => setDeleting(m)}
                >
                  <Trash2 size={15} aria-hidden="true" />
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {viewed && viewedUrl && (
        <Sheet
          open
          onClose={() => setViewing(null)}
          title={dotJoin(member.full_name, formatDate(viewed.measured_on, 'd MMM yyyy'))}
        >
          <img
            src={viewedUrl}
            alt={t('measure.photo')}
            className="max-h-[70dvh] w-full rounded-tile object-contain"
          />
        </Sheet>
      )}
      {adding && <MeasurementSheet member={member} onClose={() => setAdding(false)} />}
      <ConfirmSheet
        open={!!deleting}
        onClose={() => setDeleting(null)}
        title={t('measure.deleteTitle')}
        body={t('measure.deleteBody')}
        confirmLabel={t('measure.delete')}
        danger
        pending={remove.isPending}
        onConfirm={() =>
          deleting &&
          remove.mutate(deleting, {
            onSuccess: () => setDeleting(null),
            onError: (e) => toast.error(errorMessage(e)),
          })
        }
      />
    </Card>
  )
}

function MeasurementSheet({ member, onClose }: { member: Member; onClose: () => void }) {
  const { t } = useTranslation()
  const { gym } = useOwnerGym()
  const add = useAddMeasurement(gym.id, member.id)
  const [id] = useState(() => crypto.randomUUID())
  const [photo, setPhoto] = useState<File | null>(null)
  const [date, setDate] = useState(todayPK())
  const [values, setValues] = useState<Record<(typeof FIELDS)[number], string>>({
    weight_kg: '',
    body_fat: '',
    chest: '',
    waist: '',
    arms: '',
  })
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)

  const submit = () => {
    const parsed = Object.fromEntries(
      FIELDS.map((f) => [f, values[f].trim() ? Number(values[f]) : null]),
    ) as Record<(typeof FIELDS)[number], number | null>
    if (!photo && FIELDS.every((f) => parsed[f] === null)) return setError(t('measure.needOne'))
    const wrong = FIELDS.find((f) => {
      const n = parsed[f]
      return n !== null && !(n >= LIMITS[f][0] && n <= LIMITS[f][1])
    })
    if (wrong)
      return setError(
        t('measure.outOfRange', {
          field: t(`measure.fields.${wrong}`),
          min: LIMITS[wrong][0],
          max: LIMITS[wrong][1],
        }),
      )
    if (date > todayPK()) return setError(t('payments.errors.futureDate'))
    setError(null)
    const v: MeasurementValues = { measured_on: date, ...parsed, note: note.trim() || null }
    add.mutate(
      { id, values: v, photo },
      {
        onSuccess: () => {
          toast.success(t('settings.saved'))
          onClose()
        },
        onError: (e) => setError(errorMessage(e)),
      },
    )
  }

  return (
    <Sheet open onClose={onClose} title={t('measure.addTitle', { name: member.full_name })}>
      <div className="flex flex-col gap-4">
        <Field
          label={t('fee.date')}
          type="date"
          max={todayPK()}
          value={date}
          onChange={(e) => setDate(e.target.value || todayPK())}
        />
        <div className="grid grid-cols-2 gap-3">
          {FIELDS.map((f) => (
            <Field
              key={f}
              label={t(`measure.fields.${f}`)}
              inputMode="decimal"
              trailing={<span className="text-caption">{t(`measure.units.${f}`)}</span>}
              value={values[f]}
              onChange={(e) =>
                setValues({ ...values, [f]: e.target.value.replace(/[^\d.]/g, '').slice(0, 5) })
              }
            />
          ))}
        </div>
        <Field
          label={`${t('fee.note')} (${t('common.optional')})`}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
        <ProgressPhotoPicker file={photo} onChange={setPhoto} />
        {error && <FormError message={error} />}
        <Button size="lg" block disabled={add.isPending} onClick={submit}>
          {add.isPending ? t('settings.saving') : t('common.save')}
        </Button>
      </div>
    </Sheet>
  )
}

function ProgressPhotoPicker({
  file,
  onChange,
}: {
  file: File | null
  onChange: (f: File | null) => void
}) {
  const { t } = useTranslation()
  const input = useRef<HTMLInputElement>(null)
  const preview = useMemo(() => (file ? URL.createObjectURL(file) : null), [file])
  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview])

  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-caption text-ink-2">
        {t('measure.photo')} ({t('common.optional')})
      </span>
      <div className="flex items-center gap-3">
        {preview && (
          <span className="relative shrink-0">
            <img src={preview} alt="" className="h-28 w-21 rounded-tile object-cover" />
            <button
              type="button"
              onClick={() => onChange(null)}
              aria-label={t('members.form.removePhoto')}
              className="absolute -end-3 -top-3 grid size-11 place-items-center"
            >
              <span className="grid size-7 place-items-center rounded-full bg-surface text-ink shadow-card">
                <X size={14} aria-hidden="true" />
              </span>
            </button>
          </span>
        )}
        <Button variant="secondary" className="flex-1" onClick={() => input.current?.click()}>
          <Camera size={16} aria-hidden="true" />
          {preview ? t('members.form.changePhoto') : t('members.form.addPhoto')}
        </Button>
      </div>
      <p className="text-caption text-ink-3">{t('measure.photoHint')}</p>
      <input
        ref={input}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          onChange(e.target.files?.[0] ?? null)
          e.target.value = ''
        }}
      />
    </div>
  )
}
