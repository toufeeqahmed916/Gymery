import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { gymKeys } from '@/features/app/owner'
import { supabase } from '@/lib/supabase'
import type { Tables } from '@/types/database'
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
