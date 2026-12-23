import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { gymKeys, useInvalidateMemberMoney } from '@/features/app/owner'
import { supabase } from '@/lib/supabase'
import type { Tables, TablesUpdate } from '@/types/database'
import type { planToRow } from './schemas'

export type Plan = Tables<'plans'>
type PlanValues = ReturnType<typeof planToRow> & { sort?: number }

export function usePlans(gymId: string) {
  return useQuery({
    queryKey: gymKeys.plans(gymId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('plans')
        .select('*')
        .eq('gym_id', gymId)
        .order('sort')
        .order('duration_days')
      if (error) throw error
      return data
    },
  })
}

export function useSavePlan(gymId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (input: { id?: string; values: PlanValues }) => {
      if (input.id) {
        const { error } = await supabase.from('plans').update(input.values).eq('id', input.id)
        if (error) throw error
      } else {
        const { error } = await supabase.from('plans').insert({ ...input.values, gym_id: gymId })
        if (error) throw error
      }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: gymKeys.plans(gymId) }),
  })
}

export function useSetPlanActive(gymId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, active }: { id: string; active: boolean }) => {
      const { error } = await supabase.from('plans').update({ active }).eq('id', id)
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: gymKeys.plans(gymId) }),
  })
}

/** Plans used by any membership cannot be deleted (FK) — turn them off instead. */
export function useDeletePlan(gymId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('plans').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: gymKeys.plans(gymId) }),
  })
}

// ---------------------------------------------------------------- add-ons

export type Addon = Tables<'addons'>
const addonsKey = (gymId: string) => [...gymKeys.all(gymId), 'addons'] as const

export function useAddons(gymId: string) {
  return useQuery({
    queryKey: addonsKey(gymId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('addons')
        .select('*')
        .eq('gym_id', gymId)
        .order('active', { ascending: false })
        .order('name')
      if (error) throw error
      return data.map((a) => ({ ...a, price: Number(a.price) }))
    },
  })
}

export function useSaveAddon(gymId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (input: {
      id?: string
      values: Required<Pick<TablesUpdate<'addons'>, 'name' | 'price' | 'active'>>
    }) => {
      const { error } = input.id
        ? await supabase.from('addons').update(input.values).eq('id', input.id)
        : await supabase.from('addons').insert({ ...input.values, gym_id: gymId })
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: addonsKey(gymId) }),
  })
}

/** Safe any time: past sales keep their own name and price on the invoice. */
export function useDeleteAddon(gymId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('addons').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: addonsKey(gymId) }),
  })
}

/** Selling adds a 'product' invoice to the member's dues. */
export function useSellAddon(gymId: string, memberId: string) {
  const invalidate = useInvalidateMemberMoney(gymId, memberId)
  return useMutation({
    mutationFn: async (input: { id: string; addonId: string; price: number }) => {
      const { data, error } = await supabase.rpc('rpc_sell_addon', {
        p_id: input.id,
        p_member_id: memberId,
        p_addon_id: input.addonId,
        p_price: input.price,
      })
      if (error) throw error
      return data as { invoice_id: string }
    },
    onSuccess: invalidate,
  })
}

/** Undo a sale made by mistake; refused once a payment was recorded on it. */
export function useCancelAddon(gymId: string, memberId: string) {
  const invalidate = useInvalidateMemberMoney(gymId, memberId)
  return useMutation({
    mutationFn: async (invoiceId: string) => {
      const { error } = await supabase.rpc('rpc_cancel_addon', { p_invoice_id: invoiceId })
      if (error) throw error
    },
    onSuccess: invalidate,
  })
}
