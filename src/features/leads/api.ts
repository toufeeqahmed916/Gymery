import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { z } from 'zod'
import { phoneOptional, rupeesOptional, toRupees } from '@/features/app/fields'
import { gymKeys } from '@/features/app/owner'
import { toStoragePhonePK } from '@/lib/format'
import { supabase } from '@/lib/supabase'
import type { LeadRow, LeadSource, LeadStage, TablesUpdate } from '@/types/database'

export type Lead = LeadRow
export const STAGES: LeadStage[] = ['new', 'contacted', 'trial', 'joined', 'lost']
export const SOURCES: LeadSource[] = [
  'walk_in',
  'call',
  'instagram',
  'facebook',
  'referral',
  'other',
]

export const leadKeys = {
  all: (gymId: string) => [...gymKeys.all(gymId), 'leads'] as const,
}

const optionalDate = z.union([z.literal(''), z.iso.date('form.dateInvalid')])

export const leadSchema = z.object({
  name: z.string().trim().min(2, 'form.nameShort').max(80),
  phone: phoneOptional,
  source: z.enum(SOURCES as [LeadSource, ...LeadSource[]]),
  interest: z.string().trim().max(120),
  budget: rupeesOptional,
  next_follow_up: optionalDate,
  notes: z.string().trim().max(500),
})
export type LeadFormValues = z.infer<typeof leadSchema>

export function leadToRow(v: LeadFormValues) {
  return {
    name: v.name,
    phone: v.phone ? toStoragePhonePK(v.phone) : null,
    source: v.source,
    interest: v.interest || null,
    budget: v.budget ? toRupees(v.budget) : null,
    next_follow_up: v.next_follow_up || null,
    notes: v.notes || null,
  }
}

export function useLeads(gymId: string) {
  return useQuery({
    queryKey: leadKeys.all(gymId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('leads')
        .select('*')
        .eq('gym_id', gymId)
        .order('created_at', { ascending: false })
        .limit(500)
      if (error) throw error
      return data
    },
  })
}

function useInvalidateLeads(gymId: string) {
  const qc = useQueryClient()
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: leadKeys.all(gymId) }),
      qc.invalidateQueries({ queryKey: [...gymKeys.all(gymId), 'dashboard'] }),
    ])
}

export function useSaveLead(gymId: string) {
  const invalidate = useInvalidateLeads(gymId)
  return useMutation({
    mutationFn: async (input: { id?: string; values: TablesUpdate<'leads'> }) => {
      if (input.id) {
        const { error } = await supabase.from('leads').update(input.values).eq('id', input.id)
        if (error) throw error
      } else {
        const { error } = await supabase
          .from('leads')
          .insert({ ...input.values, name: input.values.name ?? '', gym_id: gymId })
        if (error) throw error
      }
    },
    onSuccess: invalidate,
  })
}

export function useDeleteLead(gymId: string) {
  const invalidate = useInvalidateLeads(gymId)
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('leads').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: invalidate,
  })
}

/** After Add member: link the referrer and/or mark the lead as joined. */
export async function linkNewMember(
  memberId: string,
  referredBy: string | null,
  leadId: string | null,
) {
  if (!referredBy && !leadId) return
  const { error } = await supabase.rpc('rpc_link_new_member', {
    p_member_id: memberId,
    p_referred_by: referredBy,
    p_lead_id: leadId,
  })
  if (error) throw error
}

export async function fetchLead(id: string) {
  const { data, error } = await supabase.from('leads').select('*').eq('id', id).maybeSingle()
  if (error) throw error
  return data
}
