import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { gymKeys, useInvalidateMemberMoney } from '@/features/app/owner'
import { compressImage } from '@/lib/image'
import { supabase } from '@/lib/supabase'
import type { Json, PlanBlock, PtSaleRow, TablesUpdate } from '@/types/database'
export { readBlocks } from '@/lib/blocks'

export const trainerKeys = {
  all: (gymId: string) => [...gymKeys.trainers(gymId), 'all'] as const,
  allStats: (gymId: string) => [...gymKeys.all(gymId), 'payments', 'trainer-stats'] as const,
  stats: (gymId: string, from: string, to: string) =>
    [...trainerKeys.allStats(gymId), from, to] as const,
  packages: (gymId: string) => [...gymKeys.all(gymId), 'pt-packages'] as const,
  memberPt: (gymId: string, memberId: string) =>
    [...gymKeys.member(gymId, memberId), 'pt'] as const,
  memberPlans: (gymId: string, memberId: string) =>
    [...gymKeys.member(gymId, memberId), 'plans'] as const,
  measurements: (gymId: string, memberId: string) =>
    [...gymKeys.member(gymId, memberId), 'measurements'] as const,
}

// ---------------------------------------------------------------- trainers (names only)

export function useAllTrainers(gymId: string) {
  return useQuery({
    queryKey: trainerKeys.all(gymId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('trainers')
        .select('*')
        .eq('gym_id', gymId)
        .order('active', { ascending: false })
        .order('name')
      if (error) throw error
      return data.map((t) => ({
        ...t,
        salary: Number(t.salary),
        commission_pct: Number(t.commission_pct),
      }))
    },
  })
}

export type TrainerStats = Record<
  string,
  { members: number; pt_active: number; sessions: number; pt_revenue: number; commission: number }
>

export function useTrainerStats(gymId: string, from: string, to: string) {
  return useQuery({
    queryKey: trainerKeys.stats(gymId, from, to),
    queryFn: async () => {
      const { data, error } = await supabase.rpc('trainer_stats', { p_from: from, p_to: to })
      if (error) throw error
      return (data ?? {}) as unknown as TrainerStats
    },
  })
}

export function useSaveTrainer(gymId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (input: { id?: string; values: TablesUpdate<'trainers'> }) => {
      if (input.id) {
        const { error } = await supabase.from('trainers').update(input.values).eq('id', input.id)
        if (error) throw error
      } else {
        const { error } = await supabase
          .from('trainers')
          .insert({ ...input.values, name: input.values.name ?? '', gym_id: gymId })
        if (error) throw error
      }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: gymKeys.trainers(gymId) }),
  })
}

// ---------------------------------------------------------------- PT packages

export function usePtPackages(gymId: string) {
  return useQuery({
    queryKey: trainerKeys.packages(gymId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('pt_packages')
        .select('*')
        .eq('gym_id', gymId)
        .order('active', { ascending: false })
        .order('sessions')
      if (error) throw error
      return data.map((p) => ({ ...p, price: Number(p.price) }))
    },
  })
}

export function useSavePtPackage(gymId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (input: { id?: string; values: TablesUpdate<'pt_packages'> }) => {
      if (input.id) {
        const { error } = await supabase.from('pt_packages').update(input.values).eq('id', input.id)
        if (error) throw error
      } else {
        const v = input.values
        const { error } = await supabase.from('pt_packages').insert({
          ...v,
          name: v.name ?? '',
          sessions: v.sessions ?? 1,
          price: v.price ?? 0,
          validity_days: v.validity_days ?? 30,
          gym_id: gymId,
        })
        if (error) throw error
      }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: trainerKeys.packages(gymId) }),
  })
}

// ---------------------------------------------------------------- member PT

export function useMemberPt(gymId: string, memberId: string) {
  return useQuery({
    queryKey: trainerKeys.memberPt(gymId, memberId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('pt_sales')
        .select(
          '*, pt_packages!pt_sales_package_id_fkey(name), trainers!pt_sales_trainer_id_fkey(name), pt_sessions!pt_sessions_pt_sale_id_fkey(id, session_at)',
        )
        .eq('member_id', memberId)
        .order('start_date', { ascending: false })
        .limit(20)
      if (error) throw error
      return data as unknown as (PtSaleRow & {
        pt_packages: { name: string } | null
        trainers: { name: string } | null
        pt_sessions: { id: string; session_at: string }[]
      })[]
    },
  })
}

export function useSellPt(gymId: string, memberId: string) {
  const invalidate = useInvalidateMemberMoney(gymId, memberId)
  return useMutation({
    mutationFn: async (input: {
      id: string
      packageId: string
      trainerId: string | null
      price: number
      startDate: string
    }) => {
      const { data, error } = await supabase.rpc('rpc_sell_pt', {
        p_id: input.id,
        p_member_id: memberId,
        p_package_id: input.packageId,
        p_trainer_id: input.trainerId,
        p_price: input.price,
        p_start_date: input.startDate,
      })
      if (error) throw error
      return data as { sale_id: string; invoice_id: string | null }
    },
    onSuccess: invalidate,
  })
}

export function useMarkSession(gymId: string, memberId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (saleId: string) => {
      const { error } = await supabase
        .from('pt_sessions')
        .insert({ gym_id: gymId, pt_sale_id: saleId })
      if (error) throw error
    },
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: trainerKeys.memberPt(gymId, memberId) }),
        qc.invalidateQueries({ queryKey: trainerKeys.allStats(gymId) }),
      ]),
  })
}

export function useUndoSession(gymId: string, memberId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (sessionId: string) => {
      const { error } = await supabase.from('pt_sessions').delete().eq('id', sessionId)
      if (error) throw error
    },
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: trainerKeys.memberPt(gymId, memberId) }),
        qc.invalidateQueries({ queryKey: trainerKeys.allStats(gymId) }),
      ]),
  })
}

// ---------------------------------------------------------------- workout / diet plans

export function useMemberPlans(gymId: string, memberId: string) {
  return useQuery({
    queryKey: trainerKeys.memberPlans(gymId, memberId),
    queryFn: async () => {
      const [w, d] = await Promise.all([
        supabase
          .from('workout_plans')
          .select('*')
          .eq('member_id', memberId)
          .eq('active', true)
          .order('updated_at', { ascending: false })
          .limit(1)
          .maybeSingle(),
        supabase
          .from('diet_plans')
          .select('*')
          .eq('member_id', memberId)
          .eq('active', true)
          .order('updated_at', { ascending: false })
          .limit(1)
          .maybeSingle(),
      ])
      if (w.error) throw w.error
      if (d.error) throw d.error
      return { workout: w.data, diet: d.data }
    },
  })
}

export function useSaveWorkout(gymId: string, memberId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (input: { id?: string; name: string; days: PlanBlock[] }) => {
      const values = { name: input.name, days: input.days as unknown as Json }
      const { error } = input.id
        ? await supabase.from('workout_plans').update(values).eq('id', input.id)
        : await supabase
            .from('workout_plans')
            .insert({ ...values, gym_id: gymId, member_id: memberId })
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: trainerKeys.memberPlans(gymId, memberId) }),
  })
}

export type DietValues = {
  name: string
  calories: number | null
  protein: number | null
  carbs: number | null
  fat: number | null
  meals: PlanBlock[]
}

export function useSaveDiet(gymId: string, memberId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (input: DietValues & { id?: string }) => {
      const { id, meals, ...rest } = input
      const values = { ...rest, meals: meals as unknown as Json }
      const { error } = id
        ? await supabase.from('diet_plans').update(values).eq('id', id)
        : await supabase
            .from('diet_plans')
            .insert({ ...values, gym_id: gymId, member_id: memberId })
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: trainerKeys.memberPlans(gymId, memberId) }),
  })
}

export function useRemovePlan(gymId: string, memberId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (input: { kind: 'workout' | 'diet'; id: string }) => {
      const table = input.kind === 'workout' ? 'workout_plans' : 'diet_plans'
      const { error } = await supabase.from(table).delete().eq('id', input.id)
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: trainerKeys.memberPlans(gymId, memberId) }),
  })
}

// ---------------------------------------------------------------- measurements

export function useMeasurements(gymId: string, memberId: string) {
  return useQuery({
    queryKey: trainerKeys.measurements(gymId, memberId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('measurements')
        .select('*')
        .eq('member_id', memberId)
        .order('measured_on', { ascending: false })
        .limit(50)
      if (error) throw error
      const n = (v: number | null) => (v === null ? null : Number(v))
      return data.map((m) => ({
        ...m,
        weight_kg: n(m.weight_kg),
        body_fat: n(m.body_fat),
        chest: n(m.chest),
        waist: n(m.waist),
        arms: n(m.arms),
      }))
    },
  })
}

export type MeasurementValues = {
  measured_on: string
  weight_kg: number | null
  body_fat: number | null
  chest: number | null
  waist: number | null
  arms: number | null
  note: string | null
}

/** Private, and only ever shown inside the owner app (never on the member card). */
async function uploadProgressPhoto(gymId: string, measurementId: string, file: File) {
  const blob = await compressImage(file, 'photo')
  const path = `${gymId}/progress/${measurementId}.webp`
  const { error } = await supabase.storage
    .from('member-photos')
    .upload(path, blob, { contentType: 'image/webp', upsert: true })
  if (error) throw error
  return path
}

async function removeProgressPhoto(path: string) {
  const { error } = await supabase.storage.from('member-photos').remove([path])
  if (error) console.warn('remove progress photo', error)
}

/** `id` is made by the form, so trying again after a lost connection saves it only once. */
export function useAddMeasurement(gymId: string, memberId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (input: { id: string; values: MeasurementValues; photo: File | null }) => {
      const { id, values, photo } = input
      const photo_url = photo ? await uploadProgressPhoto(gymId, id, photo) : null
      const { error } = await supabase
        .from('measurements')
        .insert({ ...values, id, photo_url, gym_id: gymId, member_id: memberId })
      // 23505: the first try did reach the database
      if (error && error.code !== '23505') throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: trainerKeys.measurements(gymId, memberId) }),
  })
}

export function useDeleteMeasurement(gymId: string, memberId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (m: { id: string; photo_url: string | null }) => {
      const { error } = await supabase.from('measurements').delete().eq('id', m.id)
      if (error) throw error
      if (m.photo_url) await removeProgressPhoto(m.photo_url)
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: trainerKeys.measurements(gymId, memberId) }),
  })
}
