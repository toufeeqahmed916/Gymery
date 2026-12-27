import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { readFunctionError } from '@/lib/errors'
import { todayPK, toStoragePhonePK } from '@/lib/format'
import { compressImage } from '@/lib/image'
import { supabase } from '@/lib/supabase'
import type { AdminGymRow, ClientRequestRow, GymStatus } from '@/types/database'
import {
  newSlug,
  periodMonths,
  type ClientValues,
  type DealValues,
  type EditGymValues,
} from './schemas'

export const adminKeys = {
  all: ['admin'] as const,
  gyms: ['admin', 'gyms'] as const,
  stats: ['admin', 'stats'] as const,
  requests: ['admin', 'requests'] as const,
  payments: (gymId: string) => ['admin', 'gym', gymId, 'payments'] as const,
}

export type PlatformStats = {
  gyms_total: number
  gyms_active: number
  gyms_expiring: number
  gyms_read_only: number
  gyms_suspended: number
  members_total: number
  income_month: number
  mrr: number
}

/** Owner credentials, returned once by the Edge Functions. */
export type Credentials = {
  email: string
  temp_password: string
  owner_name: string | null
  owner_phone: string | null
  gym_name: string
}

// ---------------------------------------------------------------- reads

export function useAdminGyms() {
  return useQuery({
    queryKey: adminKeys.gyms,
    queryFn: async (): Promise<AdminGymRow[]> => {
      const { data, error } = await supabase.rpc('admin_list_gyms')
      if (error) throw error
      return data.map((g) => ({ ...g, members_count: Number(g.members_count) }))
    },
  })
}

export function usePlatformStats() {
  return useQuery({
    queryKey: adminKeys.stats,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('admin_platform_stats')
      if (error) throw error
      return data as PlatformStats
    },
  })
}

export function useClientRequests() {
  return useQuery({
    queryKey: adminKeys.requests,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('client_requests')
        .select('*')
        .order('created_at', { ascending: false })
      if (error) throw error
      return data
    },
  })
}

export function useGymPayments(gymId: string) {
  return useQuery({
    queryKey: adminKeys.payments(gymId),
    queryFn: async () => {
      const { data, error } = await supabase.rpc('admin_gym_payments', { p_gym_id: gymId })
      if (error) throw error
      return data
    },
  })
}

// ---------------------------------------------------------------- logo

async function uploadLogo(gymId: string, file: File): Promise<string> {
  const blob = await compressImage(file, 'logo')
  const path = `${gymId}/logo-${Date.now()}.webp`
  const { error } = await supabase.storage
    .from('logos')
    .upload(path, blob, { contentType: 'image/webp', upsert: true })
  if (error) throw error
  const { data } = supabase.storage.from('logos').getPublicUrl(path)
  const { error: updateError } = await supabase.rpc('admin_set_gym_logo', {
    p_gym_id: gymId,
    p_logo_url: data.publicUrl,
  })
  if (updateError) throw updateError
  return data.publicUrl
}

// ---------------------------------------------------------------- writes

/** Adds a waiting client, or changes one (id). Returns its id. */
export function useSaveClient(id?: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (v: ClientValues): Promise<string> => {
      const row = {
        gym_name: v.gym_name,
        city: v.city || null,
        address: v.address || null,
        gym_phone: v.gym_phone ? toStoragePhonePK(v.gym_phone) : null,
        owner_name: v.owner_name,
        owner_email: v.owner_email,
        owner_phone: toStoragePhonePK(v.owner_phone) ?? '',
        fee_amount: Number(v.amount),
        fee_months: periodMonths(v.period),
        method: v.method,
        note: v.note || null,
      }
      const table = supabase.from('client_requests')
      const { data, error } = await (
        id ? table.update(row).eq('id', id) : table.insert({ ...row, slug: newSlug(v.gym_name) })
      )
        .select('id')
        .single()
      if (error) throw error
      return data.id
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: adminKeys.requests }),
  })
}

export function useSetRequestStatus() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, status }: { id: string; status: 'pending' | 'rejected' }) => {
      const { error } = await supabase.from('client_requests').update({ status }).eq('id', id)
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: adminKeys.requests }),
  })
}

/**
 * Creates the login and the gym. In the database, the new gym picks up this request: end date,
 * agreed fee, first payment and "approved" are saved together with it (migration 2000).
 */
export function useApproveClient() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (r: ClientRequestRow): Promise<Credentials> => {
      const { data, error } = await supabase.functions.invoke<Omit<Credentials, 'gym_name'>>(
        'admin-create-gym',
        {
          body: {
            gym_name: r.gym_name,
            slug: r.slug,
            city: r.city ?? undefined,
            address: r.address ?? undefined,
            gym_phone: r.gym_phone ?? undefined,
            owner_name: r.owner_name,
            owner_email: r.owner_email,
            owner_phone: r.owner_phone,
            // There is one plan, but the function still asks for these two; the database
            // replaces the date with the one from the deal.
            plan_tier: 'pro',
            subscription_end: todayPK(),
          },
        },
      )
      if (error) await readFunctionError(error, 'admin-create-gym')
      if (!data) throw new Error('empty_response')
      return { ...data, gym_name: r.gym_name }
    },
    onSettled: () => void qc.invalidateQueries({ queryKey: adminKeys.all }),
  })
}

export function useUpdateGym(gym: Pick<AdminGymRow, 'id' | 'slug' | 'plan_tier'>) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (values: EditGymValues) => {
      const { error } = await supabase.rpc('admin_update_gym', {
        p_gym_id: gym.id,
        p_name: values.gym_name,
        p_slug: gym.slug,
        p_city: values.city,
        p_address: values.address,
        p_phone: values.gym_phone ? (toStoragePhonePK(values.gym_phone) ?? '') : '',
        p_whatsapp_phone: values.gym_phone ? (toStoragePhonePK(values.gym_phone) ?? '') : '',
        p_plan_tier: gym.plan_tier,
        p_subscription_end: values.subscription_end,
        p_owner_name: values.owner_name,
        p_owner_phone: toStoragePhonePK(values.owner_phone) ?? '',
      })
      if (error) throw error
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: adminKeys.all }),
  })
}

export function useChangeLogo(gymId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (file: File) => uploadLogo(gymId, file),
    onSuccess: () => void qc.invalidateQueries({ queryKey: adminKeys.gyms }),
  })
}

export function useRecordPayment(gymId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (values: DealValues) => {
      const { error } = await supabase.rpc('admin_record_payment', {
        p_gym_id: gymId,
        p_amount: Number(values.amount),
        p_method: values.method,
        p_months: periodMonths(values.period),
        p_note: values.note || undefined,
      })
      if (error) throw error
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: adminKeys.all }),
  })
}

export function useSetGymStatus(gymId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (status: GymStatus) => {
      const { error } = await supabase.rpc('admin_set_gym_status', {
        p_gym_id: gymId,
        p_status: status,
      })
      if (error) throw error
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: adminKeys.all }),
  })
}

export function useResetOwnerPassword(gymId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (): Promise<Omit<Credentials, 'gym_name'>> => {
      const { data, error } = await supabase.functions.invoke<Omit<Credentials, 'gym_name'>>(
        'admin-reset-password',
        { body: { gym_id: gymId } },
      )
      if (error) await readFunctionError(error, 'admin-reset-password')
      if (!data) throw new Error('empty_response')
      return data
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: adminKeys.gyms }),
  })
}
