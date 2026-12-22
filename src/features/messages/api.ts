import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { addDays, format, parseISO } from 'date-fns'
import { todayPK } from '@/lib/format'
import { supabase } from '@/lib/supabase'
import type { MessageReason, Tables } from '@/types/database'

export type QueueItem = Tables<'message_queue'>

/** Order of the groups on the Messages screen (§7.2.10). */
export const REASON_ORDER: MessageReason[] = [
  'renewal',
  'overdue',
  'due_fee',
  'inactive',
  'win_back',
  'birthday',
  'lead_follow_up',
  'trial_ending',
]

/** Pending reminders older than this are dropped from the list (they are stale). */
export const KEEP_DAYS = 7

export const messageKeys = {
  all: (gymId: string) => ['gym', gymId, 'messages'] as const,
}

/**
 * Today's queue plus anything still pending from the last week. Makes sure today's
 * reminders exist first (the 07:00 cron may not have run yet; the RPC is idempotent).
 */
export function useMessageQueue(gymId: string, canWrite: boolean) {
  return useQuery({
    queryKey: messageKeys.all(gymId),
    staleTime: 60_000,
    queryFn: async () => {
      if (canWrite && navigator.onLine) {
        const { error } = await supabase.rpc('rpc_generate_messages')
        if (error) console.warn('generate messages', error)
      }
      const from = format(addDays(parseISO(todayPK()), -(KEEP_DAYS - 1)), 'yyyy-MM-dd')
      const { data, error } = await supabase
        .from('message_queue')
        .select('*')
        .eq('gym_id', gymId)
        .gte('due_date', from)
        .order('due_date', { ascending: false })
        .order('created_at')
      if (error) throw error
      return data
    },
  })
}

export type QueueSummary = { today: number; sent: number; skipped: number; toSend: number }

export function summarize(items: QueueItem[] | undefined, today = todayPK()): QueueSummary {
  const list = items ?? []
  const todays = list.filter((i) => i.due_date === today)
  return {
    today: todays.length,
    sent: todays.filter((i) => i.status === 'sent').length,
    skipped: todays.filter((i) => i.status === 'skipped').length,
    toSend: list.filter((i) => i.status === 'pending').length,
  }
}

/** Sent / skipped / back to pending. Updates the list at once, then confirms. */
export function useSetMessageStatus(gymId: string) {
  const qc = useQueryClient()
  const key = messageKeys.all(gymId)
  return useMutation({
    mutationFn: async (v: { id: string; status: QueueItem['status'] }) => {
      const patch =
        v.status === 'sent'
          ? { status: v.status, sent_at: new Date().toISOString() }
          : { status: v.status, sent_at: null }
      const { error } = await supabase.from('message_queue').update(patch).eq('id', v.id)
      if (error) throw error
    },
    onMutate: async (v) => {
      await qc.cancelQueries({ queryKey: key })
      const before = qc.getQueryData<QueueItem[]>(key)
      qc.setQueryData<QueueItem[]>(key, (list) =>
        list?.map((i) =>
          i.id === v.id
            ? {
                ...i,
                status: v.status,
                sent_at: v.status === 'sent' ? new Date().toISOString() : null,
              }
            : i,
        ),
      )
      return { before }
    },
    onError: (_err, _v, ctx) => {
      if (ctx?.before) qc.setQueryData(key, ctx.before)
    },
  })
}
