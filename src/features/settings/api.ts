import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { TFunction } from 'i18next'
import { gymKeys } from '@/features/app/owner'
import { refreshAuthState, type Gym } from '@/features/auth/session'
import { formatDate, formatTime } from '@/lib/format'
import { compressImage } from '@/lib/image'
import { supabase } from '@/lib/supabase'
import type { Database, Json, Tables } from '@/types/database'

type GymUpdate = Database['public']['Tables']['gyms']['Update']

/** Opening hours stored in gyms.timings (§7.2.16). */
export type Timings = { open: string; close: string }

export function readTimings(raw: Json): Timings | null {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const open = raw.open
    const close = raw.close
    if (typeof open === 'string' && typeof close === 'string' && open && close) {
      return { open, close }
    }
  }
  return null
}

/** Saves part of the gym row, then refreshes the signed-in state (top bar, receipts…). */
export function useUpdateGym(gymId: string) {
  return useMutation({
    mutationFn: async (patch: GymUpdate) => {
      const { error } = await supabase.from('gyms').update(patch).eq('id', gymId)
      if (error) throw error
      await refreshAuthState()
    },
  })
}

/** New logo: compressed (≤ 200 KB), public bucket `logos/<gym>/…`, then saved on the gym. */
export function useUploadLogo(gymId: string) {
  return useMutation({
    mutationFn: async (file: File) => {
      const blob = await compressImage(file, 'logo')
      const path = `${gymId}/logo-${Date.now()}.webp`
      const { error } = await supabase.storage
        .from('logos')
        .upload(path, blob, { contentType: 'image/webp' })
      if (error) throw error
      const url = supabase.storage.from('logos').getPublicUrl(path).data.publicUrl
      const { error: saveError } = await supabase
        .from('gyms')
        .update({ logo_url: url })
        .eq('id', gymId)
      if (saveError) throw saveError
      await refreshAuthState()
    },
  })
}

export type Template = Tables<'message_templates'>

/** Saves one template body; creates it if this gym never had that key/language. */
export function useSaveTemplate(gymId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (v: { id?: string; key: string; language: 'en' | 'ur'; body: string }) => {
      if (v.id) {
        const { error } = await supabase
          .from('message_templates')
          .update({ body: v.body })
          .eq('id', v.id)
        if (error) throw error
      } else {
        const { error } = await supabase
          .from('message_templates')
          .insert({ gym_id: gymId, key: v.key, language: v.language, body: v.body })
        if (error) throw error
      }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: gymKeys.templates(gymId) }),
  })
}

export function usePlatformPayments(gymId: string) {
  return useQuery({
    queryKey: [...gymKeys.all(gymId), 'platform-payments'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('platform_payments')
        .select('*')
        .eq('gym_id', gymId)
        .order('period_to', { ascending: false })
        .limit(12)
      if (error) throw error
      return data
    },
  })
}

/**
 * Everything the owner may want to keep (§7.2.16 "export data"): members, all
 * payments, open dues and the last 90 days of check-ins, one Excel file.
 */
export async function exportGymData(gym: Pick<Gym, 'id' | 'name' | 'slug'>, t: TFunction) {
  const XLSX = await import('xlsx')
  const since = new Date(Date.now() - 90 * 86400_000).toISOString()
  const [members, payments, dues, checkins] = await Promise.all([
    supabase.from('v_member_status').select('*').eq('gym_id', gym.id).order('full_name'),
    supabase
      .from('payments')
      .select('*')
      .eq('gym_id', gym.id)
      .order('paid_at', { ascending: true }),
    supabase.from('invoices').select('*').eq('gym_id', gym.id).gt('balance', 0).order('due_date'),
    supabase
      .from('checkins')
      .select('*')
      .eq('gym_id', gym.id)
      .gte('checked_at', since)
      .order('checked_at', { ascending: true }),
  ])
  for (const r of [members, payments, dues, checkins]) if (r.error) throw r.error

  const names = new Map((members.data ?? []).map((m) => [m.id, m]))
  const who = (id: string) => names.get(id)?.full_name ?? ''
  const code = (id: string) => names.get(id)?.member_code ?? ''

  const book = XLSX.utils.book_new()
  const add = (rows: Record<string, unknown>[], name: string) =>
    XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(rows), name.slice(0, 31))

  add(
    (members.data ?? []).map((m) => ({
      [t('settings.export.cols.code')]: m.member_code,
      [t('settings.export.cols.name')]: m.full_name,
      [t('settings.export.cols.phone')]: m.phone ?? '',
      [t('settings.export.cols.status')]: m.active ? t(`status.${m.status}`) : t('status.inactive'),
      [t('settings.export.cols.plan')]: m.plan_name ?? '',
      [t('settings.export.cols.endDate')]: m.end_date ?? '',
      [t('settings.export.cols.dues')]: m.dues,
      [t('settings.export.cols.joined')]: m.join_date,
    })),
    t('settings.export.sheets.members'),
  )
  add(
    (payments.data ?? []).map((p) => ({
      [t('payments.cols.receipt')]: p.receipt_no,
      [t('payments.cols.date')]: formatDate(p.paid_at, 'yyyy-MM-dd'),
      [t('payments.cols.time')]: formatTime(p.paid_at),
      [t('payments.cols.member')]: who(p.member_id),
      [t('payments.cols.code')]: code(p.member_id),
      [t('payments.cols.amount')]: p.amount,
      [t('payments.cols.method')]: t(`fee.methods.${p.method}`),
      [t('payments.cols.note')]: p.note ?? '',
      [t('payments.cols.voided')]: p.voided ? t('common.yes') : '',
      [t('payments.cols.voidReason')]: p.void_reason ?? '',
    })),
    t('settings.export.sheets.payments'),
  )
  add(
    (dues.data ?? []).map((i) => ({
      [t('payments.cols.member')]: who(i.member_id),
      [t('payments.cols.code')]: code(i.member_id),
      [t('payments.cols.for')]: i.description ?? t(`payments.invoiceTypes.${i.type}`),
      [t('settings.export.cols.due')]: i.amount_due,
      [t('settings.export.cols.balance')]: i.balance,
      [t('payments.cols.date')]: i.due_date,
    })),
    t('settings.export.sheets.dues'),
  )
  add(
    (checkins.data ?? []).map((c) => ({
      [t('payments.cols.date')]: c.checkin_date,
      [t('payments.cols.time')]: formatTime(c.checked_at),
      [t('payments.cols.member')]: who(c.member_id),
      [t('payments.cols.code')]: code(c.member_id),
      [t('settings.export.cols.source')]: t(`attendance.source.${c.source}`),
    })),
    t('settings.export.sheets.checkins'),
  )
  XLSX.writeFile(book, `gymery-${gym.slug}-${formatDate(new Date(), 'yyyy-MM-dd')}.xlsx`)
}
