import {
  CalendarClock,
  CalendarX,
  Cake,
  CircleCheck,
  CircleSlash,
  Clock3,
  HeartHandshake,
  MessageCircle,
  PencilLine,
  Undo2,
  UserRoundSearch,
  UserX,
  Wallet,
  type LucideIcon,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { toast } from 'sonner'
import { PageHeader } from '@/components/layout/PageHeader'
import { Avatar } from '@/components/shared/Avatar'
import { EmptyState } from '@/components/shared/Misc'
import { SegmentedControl } from '@/components/shared/SegmentedControl'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { useOwnerGym } from '@/features/app/owner'
import { useLeads, useSaveLead } from '@/features/leads/api'
import { useMembers, usePhotoUrls } from '@/features/members/api'
import { cardLink } from '@/features/members/lib'
import { cn } from '@/lib/cn'
import { errorMessage } from '@/lib/errors'
import { formatDate, formatTime, todayPK } from '@/lib/format'
import { openWhatsApp } from '@/lib/whatsapp'
import type { MessageReason } from '@/types/database'
import {
  REASON_ORDER,
  summarize,
  useMessageQueue,
  useSetMessageStatus,
  type QueueItem,
} from './api'

const REASON_ICON: Record<MessageReason, LucideIcon> = {
  renewal: CalendarClock,
  overdue: CalendarX,
  due_fee: Wallet,
  inactive: UserX,
  win_back: HeartHandshake,
  birthday: Cake,
  lead_follow_up: UserRoundSearch,
  trial_ending: Clock3,
  welcome: MessageCircle,
  receipt: MessageCircle,
}

type Tab = 'todo' | 'done'

/** Today's messages (§7.2.10): grouped reminders, WhatsApp in one tap, skip, progress. */
export default function MessagesPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { gym, readOnly } = useOwnerGym()
  const queue = useMessageQueue(gym.id, !readOnly)
  const members = useMembers(gym.id)
  const leads = useLeads(gym.id)
  const saveLead = useSaveLead(gym.id)
  const setStatus = useSetMessageStatus(gym.id)
  const [tab, setTab] = useState<Tab>('todo')
  const today = todayPK()

  const byId = useMemo(() => new Map((members.data ?? []).map((m) => [m.id, m])), [members.data])
  const leadById = useMemo(() => new Map((leads.data ?? []).map((l) => [l.id, l])), [leads.data])
  const items = queue.data ?? []
  const sum = summarize(items, today)
  const shown = items.filter((i) =>
    tab === 'todo' ? i.status === 'pending' : i.status !== 'pending' && i.due_date === today,
  )
  const groups = REASON_ORDER.map((reason) => ({
    reason,
    items: shown.filter((i) => i.reason === reason),
  })).filter((g) => g.items.length > 0)

  const photos = usePhotoUrls(
    gym.id,
    shown.map((i) => (i.member_id ? byId.get(i.member_id)?.photo_url : null)),
  )

  const change = (id: string, status: QueueItem['status']) =>
    setStatus.mutate({ id, status }, { onError: (err) => toast.error(errorMessage(err)) })

  /** Who a queue item is for: a member, or a lead (follow-ups, trials). */
  const contactOf = (item: QueueItem): Contact | undefined => {
    if (item.member_id) {
      const m = byId.get(item.member_id)
      return m
        ? {
            name: m.full_name,
            phone: m.phone,
            subline: m.plan_name ?? '',
            photoPath: m.photo_url,
            cardToken: m.card_token,
            to: `/app/members/${m.id}`,
          }
        : undefined
    }
    const l = item.lead_id ? leadById.get(item.lead_id) : undefined
    return l
      ? {
          name: l.name,
          phone: l.phone,
          subline: t(`leads.stages.${l.stage}`),
          photoPath: null,
          cardToken: null,
          to: `/app/leads?stage=${l.stage}`,
        }
      : undefined
  }

  const send = (item: QueueItem, c: Contact) => {
    if (!c.phone) return
    const text = c.cardToken
      ? item.text.replaceAll('{card_link}', cardLink(c.cardToken))
      : item.text
    openWhatsApp(c.phone, text)
    change(item.id, 'sent')
    // Same as "Follow up" on the Leads screen: a new lead is now contacted.
    if (item.lead_id && leadById.get(item.lead_id)?.stage === 'new')
      saveLead.mutate({ id: item.lead_id, values: { stage: 'contacted' } })
  }

  const done = sum.sent + sum.skipped
  const progress = sum.today > 0 ? done / sum.today : 0

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-5">
      <PageHeader
        title={t('messages.title')}
        onBack={() => void navigate('/app')}
        action={
          <Button
            variant="secondary"
            size="icon"
            aria-label={t('messages.editTemplates')}
            onClick={() => void navigate('/app/settings?section=templates')}
          >
            <PencilLine size={18} aria-hidden="true" />
          </Button>
        }
      />

      <Card className="flex flex-col gap-3">
        <div className="flex items-end justify-between gap-3">
          <div>
            <p className="font-display text-display-lg text-ink num">
              {queue.data ? t('messages.progress', { sent: sum.sent, total: sum.today }) : '–'}
            </p>
            <p className="text-caption text-ink-3">
              {sum.skipped > 0
                ? t('messages.skippedCount', { count: sum.skipped })
                : t('messages.progressHint')}
            </p>
          </div>
          {sum.toSend > 0 && (
            <p className="text-title font-semibold text-warning num">
              {t('messages.toSendCount', { count: sum.toSend })}
            </p>
          )}
        </div>
        <progress
          className="progress-plum h-2 w-full overflow-hidden rounded-full"
          max={100}
          value={Math.round(progress * 100)}
          aria-label={t('messages.title')}
        />
      </Card>

      {readOnly && <p className="text-body text-ink-3">{t('messages.readOnly')}</p>}

      <SegmentedControl
        label={t('messages.title')}
        value={tab}
        onChange={setTab}
        options={[
          { value: 'todo', label: t('messages.tabs.todo') },
          { value: 'done', label: t('messages.tabs.done') },
        ]}
      />

      {queue.isPending ? (
        <p className="text-body text-ink-3">{t('common.loading')}</p>
      ) : groups.length === 0 ? (
        <Card>
          <EmptyState
            icon={tab === 'todo' ? CircleCheck : MessageCircle}
            title={tab === 'todo' ? t('messages.emptyTodo') : t('messages.emptyDone')}
            body={tab === 'todo' ? t('messages.emptyTodoBody') : undefined}
            className="py-4"
          />
        </Card>
      ) : (
        groups.map(({ reason, items: list }) => {
          const Icon = REASON_ICON[reason]
          return (
            <section key={reason} className="flex flex-col gap-2">
              <h2 className="flex items-center gap-2 px-1 font-display text-h2 text-ink">
                <Icon size={18} className="text-accent-strong" aria-hidden="true" />
                {t(`messages.reasons.${reason}`)}
                <span className="text-body font-normal text-ink-3 num">{list.length}</span>
              </h2>
              <Card className="flex flex-col divide-y divide-border px-4 py-1">
                {list.map((item) => {
                  const c = contactOf(item)
                  return (
                    <MessageRow
                      key={item.id}
                      item={item}
                      contact={c}
                      photo={c?.photoPath ? photos.data?.[c.photoPath] : null}
                      today={today}
                      readOnly={readOnly}
                      onSend={() => c && send(item, c)}
                      onSkip={() => change(item.id, 'skipped')}
                      onUndo={() => change(item.id, 'pending')}
                      onOpen={() => c && void navigate(c.to)}
                    />
                  )
                })}
              </Card>
            </section>
          )
        })
      )}
    </div>
  )
}

type Contact = {
  name: string
  phone: string | null
  subline: string
  photoPath: string | null
  cardToken: string | null
  to: string
}

function MessageRow({
  item,
  contact,
  photo,
  today,
  readOnly,
  onSend,
  onSkip,
  onUndo,
  onOpen,
}: {
  item: QueueItem
  contact: Contact | undefined
  photo: string | null | undefined
  today: string
  readOnly: boolean
  onSend: () => void
  onSkip: () => void
  onUndo: () => void
  onOpen: () => void
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const name = contact?.name ?? t('attendance.removedMember')
  const preview = item.text.replaceAll('{card_link}', '…')

  return (
    <div className="flex flex-col gap-3 py-4">
      <div className="flex items-center gap-3">
        <button type="button" onClick={onOpen} className="shrink-0" aria-label={name}>
          <Avatar name={name} src={photo} size={40} />
        </button>
        <div className="min-w-0 flex-1">
          <p dir="auto" className="truncate text-title text-ink">
            {name}
          </p>
          <p className="truncate text-caption text-ink-3">
            {item.due_date !== today
              ? t('messages.from', { date: formatDate(item.due_date, 'd MMM') })
              : (contact?.subline ?? '')}
          </p>
        </div>
        {item.status === 'sent' && (
          <span className="inline-flex items-center gap-1 text-caption font-semibold text-success">
            <CircleCheck size={15} aria-hidden="true" />
            {item.sent_at
              ? t('messages.sentAt', { time: formatTime(item.sent_at) })
              : t('messages.sent')}
          </span>
        )}
        {item.status === 'skipped' && (
          <span className="inline-flex items-center gap-1 text-caption font-semibold text-ink-3">
            <CircleSlash size={15} aria-hidden="true" />
            {t('messages.skipped')}
          </span>
        )}
      </div>

      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="rounded-tile bg-surface-2 px-3.5 py-3 text-start"
      >
        <p
          dir="auto"
          className={cn('text-body whitespace-pre-line text-ink-2', !open && 'line-clamp-3')}
        >
          {preview}
        </p>
      </button>

      {!readOnly && item.status === 'pending' && (
        <div className="grid grid-cols-[1fr_auto] gap-2">
          <Button variant="whatsapp" size="md" disabled={!contact?.phone} onClick={onSend}>
            <MessageCircle size={17} aria-hidden="true" />
            {contact?.phone ? t('messages.send') : t('messages.noPhone')}
          </Button>
          <Button variant="secondary" size="md" onClick={onSkip}>
            {t('messages.skip')}
          </Button>
        </div>
      )}
      {!readOnly && item.status !== 'pending' && (
        <Button variant="ghost" size="sm" onClick={onUndo} className="self-start">
          <Undo2 size={15} aria-hidden="true" />
          {t('messages.undo')}
        </Button>
      )}
    </div>
  )
}
