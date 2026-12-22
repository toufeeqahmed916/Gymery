import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { readFunctionError } from '@/lib/errors'
import { toStoragePhonePK } from '@/lib/format'
import { compressImage } from '@/lib/image'
import { supabase } from '@/lib/supabase'
import type { AdminGymRow, GymStatus, PaymentMethod } from '@/types/database'
import type { EditGymValues, NewGymValues, SubscriptionPaymentValues } from './schemas'

export const adminKeys = {
  all: ['admin'] as const,
  gyms: ['admin', 'gyms'] as const,
  stats: ['admin', 'stats'] as const,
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
  const { error: updateError } = await supabase
    .from('gyms')
    .update({ logo_url: data.publicUrl })
    .eq('id', gymId)
  if (updateError) throw updateError
  return data.publicUrl
}

// ---------------------------------------------------------------- writes

export function useCreateGym() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ values, logo }: { values: NewGymValues; logo: File | null }) => {
      const { data, error } = await supabase.functions.invoke<
        Omit<Credentials, 'gym_name'> & { gym_id: string }
      >('admin-create-gym', {
        body: {
          ...values,
          gym_phone: values.gym_phone || undefined,
          city: values.city || undefined,
          address: values.address || undefined,
        },
      })
      if (error) await readFunctionError(error, 'admin-create-gym')
      if (!data) throw new Error('empty_response')

      let logoFailed = false
      if (logo) {
        try {
          await uploadLogo(data.gym_id, logo)
        } catch (err) {
          console.error(err)
          logoFailed = true
        }
      }
      return { ...data, gym_name: values.gym_name, logoFailed }
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: adminKeys.all }),
  })
}

export function useUpdateGym(gymId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (values: EditGymValues) => {
      const { error } = await supabase.rpc('admin_update_gym', {
        p_gym_id: gymId,
        p_name: values.gym_name,
        p_slug: values.slug,
        p_city: values.city,
        p_address: values.address,
        p_phone: values.gym_phone ? (toStoragePhonePK(values.gym_phone) ?? '') : '',
        p_whatsapp_phone: values.gym_phone ? (toStoragePhonePK(values.gym_phone) ?? '') : '',
        p_plan_tier: values.plan_tier,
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

export function useRecordSubscription(gymId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (values: SubscriptionPaymentValues) => {
      const { error } = await supabase.rpc('admin_record_subscription', {
        p_gym_id: gymId,
        p_amount: Number(values.amount),
        p_method: values.method as PaymentMethod,
        p_period_from: values.period_from,
        p_period_to: values.period_to,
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

/** Downloads every row of one gym as JSON (§4 "Export all data"). */
export async function exportGym(gymId: string, slug: string) {
  const { data, error } = await supabase.rpc('admin_export_gym', { p_gym_id: gymId })
  if (error) throw error
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `gymery-${slug}-${new Date().toISOString().slice(0, 10)}.json`
  a.click()
  URL.revokeObjectURL(url)
}
