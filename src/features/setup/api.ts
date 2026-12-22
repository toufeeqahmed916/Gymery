import { useMutation, useQueryClient } from '@tanstack/react-query'
import { gymKeys } from '@/features/app/owner'
import { refreshAuthState } from '@/features/auth/session'
import { supabase } from '@/lib/supabase'
import type { GymSettings, Json } from '@/types/database'
import type { PreviewRow } from './import'

export async function existingPhones(gymId: string): Promise<Set<string>> {
  const { data, error } = await supabase
    .from('members')
    .select('phone')
    .eq('gym_id', gymId)
    .not('phone', 'is', null)
  if (error) throw error
  return new Set(data.map((m) => m.phone).filter((p): p is string => !!p))
}

export function useImportMembers(gymId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (rows: PreviewRow[]) => {
      let imported = 0
      // 500 per call keeps each transaction short on the free plan
      for (let i = 0; i < rows.length; i += 500) {
        const chunk = rows.slice(i, i + 500).map((r) => ({
          full_name: r.full_name,
          phone: r.phone,
          gender: r.gender,
          join_date: r.join_date,
          plan_id: r.plan_id || null,
          end_date: r.plan_id ? r.end_date : null,
          dues: r.dues,
        }))
        const { data, error } = await supabase.rpc('rpc_import_members', { p_rows: chunk as Json })
        if (error) throw Object.assign(error, { imported })
        imported += (data as { imported: number }).imported
      }
      return imported
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: gymKeys.members(gymId) }),
  })
}

export function useFinishSetup(gymId: string) {
  return useMutation({
    mutationFn: async (v: { whatsappPhone: string | null; settings: GymSettings }) => {
      const { error } = await supabase
        .from('gyms')
        .update({
          whatsapp_phone: v.whatsappPhone,
          settings: v.settings as unknown as Json,
          setup_done: true,
        })
        .eq('id', gymId)
      if (error) throw error
      await refreshAuthState()
    },
  })
}
