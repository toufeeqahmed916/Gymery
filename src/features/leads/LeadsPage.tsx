import { zodResolver } from '@hookform/resolvers/zod'
import { addDays, format, parseISO } from 'date-fns'
import {
  CalendarClock,
  Pencil,
  Plus,
  Ticket,
  Trash2,
  UserPlus,
  UserRoundSearch,
} from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { useNavigate, useSearchParams } from 'react-router'
import { toast } from 'sonner'
import { PageHeader } from '@/components/layout/PageHeader'
import { Avatar } from '@/components/shared/Avatar'
import { EmptyState, WhatsAppButton } from '@/components/shared/Misc'
import { SegmentedControl } from '@/components/shared/SegmentedControl'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { ConfirmSheet, Sheet } from '@/components/ui/dialog'
import { Field, SelectField, TextAreaField } from '@/components/ui/input'
import { toLocalPhone } from '@/features/app/fields'
import { useOwnerGym } from '@/features/app/owner'
import { FormError } from '@/features/auth/AuthShell'
import { useTemplates } from '@/features/members/api'
import { messageText } from '@/features/members/lib'
import { cn } from '@/lib/cn'
import { errorMessage } from '@/lib/errors'
import { formatDate, formatPhonePK, formatRs, todayPK } from '@/lib/format'
import type { LeadStage } from '@/types/database'
import {
  leadSchema,
  leadToRow,
  SOURCES,
  STAGES,
  useDeleteLead,
  useLeads,
  useSaveLead,
  type Lead,
  type LeadFormValues,
} from './api'

const plusDays = (date: string, n: number) => format(addDays(parseISO(date), n), 'yyyy-MM-dd')

/** §7.2.11 Leads: pipeline, follow-ups on WhatsApp, trial pass, convert in one tap. */
export default function LeadsPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const { gym, readOnly } = useOwnerGym()
  const leads = useLeads(gym.id)
  const stage = (STAGES as string[]).includes(params.get('stage') ?? '')
    ? (params.get('stage') as LeadStage)
    : 'new'
  const [editing, setEditing] = useState<Lead | 'new' | null>(
    params.get('add') === '1' && !readOnly ? 'new' : null,
  )
  const [trialFor, setTrialFor] = useState<Lead | null>(null)

  const counts = Object.fromEntries(
    STAGES.map((s) => [s, leads.data?.filter((l) => l.stage === s).length ?? 0]),
  ) as Record<LeadStage, number>
  const list = (leads.data ?? []).filter((l) => l.stage === stage)
  const setStage = (s: LeadStage) => setParams({ stage: s }, { replace: true })

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
      <PageHeader
        title={t('leads.title')}
        onBack={() => void navigate('/app/more')}
        action={
          !readOnly && (
            <Button size="sm" onClick={() => setEditing('new')}>
              <Plus size={16} aria-hidden="true" />
              {t('leads.add')}
            </Button>
          )
        }
      />

      <div
        role="tablist"
        aria-label={t('leads.title')}
        className="-mx-5 flex [scrollbar-width:none] gap-2 overflow-x-auto px-5 pb-1"
      >
        {STAGES.map((s) => (
          <button
            key={s}
            type="button"
            role="tab"
            aria-selected={stage === s}
            onClick={() => setStage(s)}
            className={cn(
              'inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full px-4 text-body font-semibold transition-colors',
              stage === s
                ? 'btn-3d-primary text-white'
                : 'bg-surface text-ink-2 shadow-card hover:text-ink',
            )}
          >
            {t(`leads.stages.${s}`)}
            <span className={cn('num', stage === s ? 'text-white/75' : 'text-ink-3')}>
              {counts[s]}
            </span>
          </button>
        ))}
      </div>

      {leads.isPending && <p className="text-body text-ink-3">{t('common.loading')}</p>}
      {leads.isLoadingError && <FormError message={errorMessage(leads.error)} />}

      {leads.data && list.length === 0 && (
        <Card>
          <EmptyState
            icon={UserRoundSearch}
            title={t('leads.empty', { stage: t(`leads.stages.${stage}`) })}
            body={stage === 'new' ? t('leads.emptyBody') : undefined}
            action={
              stage === 'new' && !readOnly ? (
                <Button onClick={() => setEditing('new')}>
                  <Plus size={18} aria-hidden="true" />
                  {t('leads.add')}
                </Button>
              ) : undefined
            }
          />
        </Card>
      )}

      <ul className="flex flex-col gap-3">
        {list.map((l) => (
          <li key={l.id}>
            <LeadCard
              lead={l}
              readOnly={readOnly}
              onEdit={() => setEditing(l)}
              onTrial={() => setTrialFor(l)}
            />
          </li>
        ))}
      </ul>

      {editing && (
        <LeadSheet
          lead={editing === 'new' ? null : editing}
          onClose={() => {
            setEditing(null)
            if (params.get('add')) setParams({ stage }, { replace: true })
          }}
        />
      )}
      {trialFor && <TrialSheet lead={trialFor} onClose={() => setTrialFor(null)} />}
    </div>
  )
}

function LeadCard({
  lead,
  readOnly,
  onEdit,
  onTrial,
}: {
  lead: Lead
  readOnly: boolean
  onEdit: () => void
  onTrial: () => void
}) {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const { gym } = useOwnerGym()
  const templates = useTemplates(gym.id)
  const save = useSaveLead(gym.id)
  const today = todayPK()

  const followUpDue = lead.next_follow_up && lead.next_follow_up <= today
  const open = lead.stage === 'new' || lead.stage === 'contacted' || lead.stage === 'trial'
  const text =
    lead.stage === 'trial'
      ? messageText(templates.data, 'trial_ending', i18n.language, t('leads.trialMessage'), {
          member_name: lead.name,
          gym_name: gym.name,
          end_date: lead.trial_end ? formatDate(lead.trial_end) : '',
        })
      : messageText(templates.data, 'lead_follow_up', i18n.language, t('leads.followUpMessage'), {
          member_name: lead.name,
          gym_name: gym.name,
        })

  const meta = [
    t(`leads.sources.${lead.source}`),
    lead.interest,
    lead.budget ? formatRs(lead.budget) : null,
  ].filter(Boolean)

  return (
    <Card className="flex flex-col gap-3 p-4">
      <div className="flex items-start gap-3">
        <Avatar name={lead.name} />
        <div className="min-w-0 flex-1">
          <p dir="auto" className="truncate text-title text-ink">
            {lead.name}
          </p>
          <p dir="auto" className="truncate text-caption text-ink-3">
            {meta.join(' · ')}
          </p>
          {lead.phone && (
            <p className="text-caption text-ink-2 num" dir="ltr">
              {formatPhonePK(lead.phone)}
            </p>
          )}
        </div>
        {!readOnly && (
          <Button variant="ghost" size="icon" onClick={onEdit} aria-label={t('common.edit')}>
            <Pencil size={16} aria-hidden="true" />
          </Button>
        )}
      </div>

      {lead.stage === 'trial' && lead.trial_end ? (
        <p className="flex items-center gap-1.5 text-caption font-semibold text-info">
          <Ticket size={14} aria-hidden="true" />
          {t('leads.trialTill', { date: formatDate(lead.trial_end, 'd MMM') })}
        </p>
      ) : (
        open &&
        lead.next_follow_up && (
          <p
            className={cn(
              'flex items-center gap-1.5 text-caption font-semibold',
              followUpDue ? 'text-warning' : 'text-ink-3',
            )}
          >
            <CalendarClock size={14} aria-hidden="true" />
            {t('leads.followUpOn', { date: formatDate(lead.next_follow_up, 'd MMM') })}
          </p>
        )
      )}
      {lead.notes && (
        <p dir="auto" className="text-caption text-ink-2">
          {lead.notes}
        </p>
      )}

      {open && !readOnly && (
        <div className="flex flex-wrap gap-2 border-t border-border pt-3">
          {lead.phone && (
            <WhatsAppButton
              phone={lead.phone}
              text={text}
              label={t('leads.followUp')}
              className="flex-1"
              onSent={() => {
                if (lead.stage === 'new')
                  save.mutate({ id: lead.id, values: { stage: 'contacted' } })
              }}
            />
          )}
          {lead.stage !== 'trial' && (
            <Button variant="secondary" size="md" className="flex-1" onClick={onTrial}>
              <Ticket size={16} aria-hidden="true" />
              {t('leads.startTrial')}
            </Button>
          )}
          <Button
            size="md"
            className="flex-1"
            onClick={() => void navigate(`/app/members/new?lead=${lead.id}`)}
          >
            <UserPlus size={16} aria-hidden="true" />
            {t('leads.convert')}
          </Button>
        </div>
      )}
    </Card>
  )
}

function LeadSheet({ lead, onClose }: { lead: Lead | null; onClose: () => void }) {
  const { t } = useTranslation()
  const { gym } = useOwnerGym()
  const save = useSaveLead(gym.id)
  const remove = useDeleteLead(gym.id)
  const [stage, setStage] = useState<LeadStage>(lead?.stage ?? 'new')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const form = useForm<LeadFormValues>({
    resolver: zodResolver(leadSchema),
    defaultValues: {
      name: lead?.name ?? '',
      phone: toLocalPhone(lead?.phone ?? null),
      source: lead?.source ?? 'walk_in',
      interest: lead?.interest ?? '',
      budget: lead?.budget ? String(lead.budget) : '',
      next_follow_up: lead?.next_follow_up ?? (lead ? '' : plusDays(todayPK(), 1)),
      notes: lead?.notes ?? '',
    },
  })
  const err = (n: keyof LeadFormValues) => {
    const m = form.formState.errors[n]?.message
    return m ? t(m as never) : undefined
  }

  const onSubmit = (v: LeadFormValues) => {
    setFormError(null)
    save.mutate(
      { id: lead?.id, values: { ...leadToRow(v), ...(lead ? { stage } : {}) } },
      {
        onSuccess: () => {
          toast.success(t('settings.saved'))
          onClose()
        },
        onError: (e) => setFormError(errorMessage(e)),
      },
    )
  }

  return (
    <Sheet open onClose={onClose} title={lead ? t('leads.edit') : t('leads.add')}>
      <form onSubmit={form.handleSubmit(onSubmit)} noValidate className="flex flex-col gap-4">
        <Field label={t('leads.form.name')} error={err('name')} {...form.register('name')} />
        <Field
          label={`${t('leads.form.phone')} (${t('common.optional')})`}
          inputMode="tel"
          dir="ltr"
          placeholder="03XXXXXXXXX"
          error={err('phone')}
          {...form.register('phone')}
        />
        <div className="grid grid-cols-2 gap-3">
          <SelectField label={t('leads.form.source')} {...form.register('source')}>
            {SOURCES.map((s) => (
              <option key={s} value={s}>
                {t(`leads.sources.${s}`)}
              </option>
            ))}
          </SelectField>
          <Field
            label={t('leads.form.followUp')}
            type="date"
            error={err('next_follow_up')}
            {...form.register('next_follow_up')}
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field
            label={t('leads.form.interest')}
            placeholder={t('leads.form.interestPlaceholder')}
            {...form.register('interest')}
          />
          <Field
            label={t('leads.form.budget')}
            inputMode="numeric"
            trailing={<span className="text-caption">Rs</span>}
            error={err('budget')}
            {...form.register('budget')}
          />
        </div>
        <TextAreaField label={t('leads.form.notes')} rows={2} {...form.register('notes')} />
        {lead && (
          <SelectField
            label={t('leads.form.stage')}
            value={stage}
            onChange={(e) => setStage(e.target.value as LeadStage)}
          >
            {STAGES.filter((s) => s !== 'joined' || lead.stage === 'joined').map((s) => (
              <option key={s} value={s}>
                {t(`leads.stages.${s}`)}
              </option>
            ))}
          </SelectField>
        )}
        {formError && <FormError message={formError} />}
        <Button type="submit" size="lg" block disabled={save.isPending}>
          {save.isPending ? t('settings.saving') : t('common.save')}
        </Button>
        {lead && (
          <Button
            type="button"
            variant="ghost"
            size="md"
            className="text-danger"
            onClick={() => setConfirmDelete(true)}
          >
            <Trash2 size={16} aria-hidden="true" />
            {t('leads.delete')}
          </Button>
        )}
      </form>
      {lead && (
        <ConfirmSheet
          open={confirmDelete}
          onClose={() => setConfirmDelete(false)}
          title={t('leads.deleteTitle', { name: lead.name })}
          body={t('leads.deleteBody')}
          confirmLabel={t('leads.delete')}
          danger
          pending={remove.isPending}
          onConfirm={() =>
            remove.mutate(lead.id, {
              onSuccess: () => {
                setConfirmDelete(false)
                onClose()
              },
              onError: (e) => toast.error(errorMessage(e)),
            })
          }
        />
      )}
    </Sheet>
  )
}

function TrialSheet({ lead, onClose }: { lead: Lead; onClose: () => void }) {
  const { t } = useTranslation()
  const { gym } = useOwnerGym()
  const save = useSaveLead(gym.id)
  const [days, setDays] = useState<'1' | '2' | '3'>('3')
  const [start, setStart] = useState(todayPK())
  const end = plusDays(start, Number(days) - 1)

  return (
    <Sheet open onClose={onClose} title={t('leads.trialTitle', { name: lead.name })}>
      <div className="flex flex-col gap-4">
        <SegmentedControl
          label={t('leads.trialDays')}
          value={days}
          onChange={setDays}
          options={(['1', '2', '3'] as const).map((d) => ({
            value: d,
            label: t('leads.days', { count: Number(d) }),
          }))}
        />
        <Field
          label={t('leads.trialStart')}
          type="date"
          value={start}
          onChange={(e) => setStart(e.target.value || todayPK())}
        />
        <p className="rounded-tile bg-surface-2 px-4 py-3 text-body text-ink-2">
          {t('leads.trialTill', { date: formatDate(end) })}
        </p>
        <Button
          size="lg"
          block
          disabled={save.isPending}
          onClick={() =>
            save.mutate(
              {
                id: lead.id,
                values: { stage: 'trial', trial_start: start, trial_end: end },
              },
              {
                onSuccess: () => {
                  toast.success(t('leads.trialStarted'))
                  onClose()
                },
                onError: (e) => toast.error(errorMessage(e)),
              },
            )
          }
        >
          <Ticket size={18} aria-hidden="true" />
          {t('leads.startTrial')}
        </Button>
      </div>
    </Sheet>
  )
}
