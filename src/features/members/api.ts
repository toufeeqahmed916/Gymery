import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { gymKeys } from '@/features/app/owner'
import { compressImage } from '@/lib/image'
import { cacheMembers, enqueue, isNetworkError } from '@/offline/queue'
import { supabase } from '@/lib/supabase'
import type { Database, Json, PaymentMethod, Tables, Views } from '@/types/database'

export type Member = Tables<'members'>
export type MemberListRow = Views<'v_member_status'>
export type Membership = Tables<'memberships'>
export type Freeze = Tables<'freezes'>
export type Invoice = Tables<'invoices'>
export type Payment = Tables<'payments'>
export type Checkin = Tables<'checkins'>
type MemberUpdate = Database['public']['Tables']['members']['Update']

// ---------------------------------------------------------------- reads

export function useMembers(gymId: string) {
  return useQuery({
    queryKey: gymKeys.members(gymId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('v_member_status')
        .select('*')
        .eq('gym_id', gymId)
        .order('full_name')
      if (error) throw error
      const rows = data.map((m) => ({ ...m, dues: Number(m.dues) }))
      // Scanner copy for offline check-in (§12); never blocks the list.
      void cacheMembers(gymId, rows).catch((err: unknown) => console.warn('member cache', err))
      return rows
    },
  })
}

/** Member photos are private: one batch of signed URLs (1 h) for every photo path. */
export function usePhotoUrls(gymId: string, paths: (string | null | undefined)[]) {
  const list = [...new Set(paths.filter((p): p is string => !!p))].sort()
  return useQuery({
    queryKey: [...gymKeys.photos(gymId), list],
    enabled: list.length > 0,
    staleTime: 50 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.storage
        .from('member-photos')
        .createSignedUrls(list, 60 * 60)
      if (error) throw error
      return Object.fromEntries(
        data.filter((d) => d.signedUrl && d.path).map((d) => [d.path as string, d.signedUrl]),
      ) as Record<string, string>
    },
  })
}

export type MemberDetail = {
  member: Member
  status: MemberListRow | null
  memberships: Membership[]
  freezes: Freeze[]
  openInvoices: Invoice[]
  /** Memberships with a fee already collected: fixed by Renew, never by Change plan. */
  paidMembershipIds: string[]
  payments: Payment[]
  checkins: Checkin[]
}

export function useMember(gymId: string, memberId: string) {
  return useQuery({
    queryKey: gymKeys.member(gymId, memberId),
    queryFn: async (): Promise<MemberDetail | null> => {
      const [member, status, memberships, invoices, payments, checkins] = await Promise.all([
        supabase.from('members').select('*').eq('id', memberId).maybeSingle(),
        supabase.from('v_member_status').select('*').eq('id', memberId).maybeSingle(),
        supabase
          .from('memberships')
          .select('*')
          .eq('member_id', memberId)
          .order('end_date', { ascending: false }),
        supabase.from('invoices').select('*').eq('member_id', memberId).order('due_date'),
        supabase
          .from('payments')
          .select('*')
          .eq('member_id', memberId)
          .order('paid_at', { ascending: false })
          .limit(30),
        supabase
          .from('checkins')
          .select('*')
          .eq('member_id', memberId)
          .order('checked_at', { ascending: false })
          .limit(30),
      ])
      for (const r of [member, status, memberships, invoices, payments, checkins]) {
        if (r.error) throw r.error
      }
      if (!member.data) return null
      const ids = (memberships.data ?? []).map((m) => m.id)
      const freezes = ids.length
        ? await supabase.from('freezes').select('*').in('membership_id', ids).order('from_date')
        : { data: [] as Freeze[], error: null }
      if (freezes.error) throw freezes.error
      return {
        member: member.data,
        status: status.data ? { ...status.data, dues: Number(status.data.dues) } : null,
        memberships: memberships.data ?? [],
        freezes: freezes.data ?? [],
        openInvoices: (invoices.data ?? []).filter((i) => i.balance > 0),
        paidMembershipIds: (invoices.data ?? [])
          .filter((i) => i.membership_id && i.balance < i.amount_due)
          .map((i) => i.membership_id as string),
        payments: payments.data ?? [],
        checkins: checkins.data ?? [],
      }
    },
  })
}

export function useTrainers(gymId: string) {
  return useQuery({
    queryKey: gymKeys.trainers(gymId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('trainers')
        .select('*')
        .eq('gym_id', gymId)
        .eq('active', true)
        .order('name')
      if (error) throw error
      return data
    },
  })
}

export function useTemplates(gymId: string) {
  return useQuery({
    queryKey: gymKeys.templates(gymId),
    staleTime: 10 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('message_templates')
        .select('*')
        .eq('gym_id', gymId)
      if (error) throw error
      return data
    },
  })
}

/** Other members with the same phone (families can share one; the form only warns). */
export async function membersWithPhone(gymId: string, phone: string, excludeId?: string) {
  let q = supabase.from('members').select('id, full_name').eq('gym_id', gymId).eq('phone', phone)
  if (excludeId) q = q.neq('id', excludeId)
  const { data, error } = await q.limit(3)
  if (error) throw error
  return data
}

// ---------------------------------------------------------------- writes

async function uploadPhoto(gymId: string, memberId: string, file: File) {
  const blob = await compressImage(file, 'photo')
  const path = `${gymId}/${memberId}-${Date.now()}.webp`
  const { error } = await supabase.storage
    .from('member-photos')
    .upload(path, blob, { contentType: 'image/webp' })
  if (error) throw error
  return path
}

export type NewMemberInput = {
  id: string
  member: Record<string, string | null>
  photo: File | null
  planId: string | null
  startDate: string | null
  discount: number
  discountReason: string | null
  admissionFee: number
  paymentAmount: number
  paymentMethod: PaymentMethod
}

export type AddMemberResult = {
  member_id: string
  member_code: string
  card_token: string
  receipts?: string[]
  balance?: number
  replayed: boolean
  photoFailed?: boolean
}

export type AddMemberOutcome = { offline: true } | (AddMemberResult & { offline?: false })

export function useAddMember(gymId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (input: NewMemberInput): Promise<AddMemberOutcome> => {
      const args = {
        p_id: input.id,
        p_member: { ...input.member, photo_url: null } as Record<string, Json>,
        p_plan_id: input.planId,
        p_start_date: input.startDate,
        p_discount: input.discount,
        p_discount_reason: input.discountReason,
        p_admission_fee: input.admissionFee,
        p_payment_amount: input.paymentAmount,
        p_payment_method: input.paymentMethod,
      }
      // No internet: save on the phone, sync later (§12). p_id makes the replay safe.
      const queueIt = async (): Promise<AddMemberOutcome> => {
        const file = input.photo
          ? await compressImage(input.photo, 'photo').catch(() => null)
          : null
        await enqueue({
          id: input.id,
          gymId,
          kind: 'member',
          args,
          label: input.member.full_name ?? '',
          file,
        })
        return { offline: true }
      }
      if (!navigator.onLine) return queueIt()

      let photoFailed = false
      if (input.photo) {
        try {
          args.p_member.photo_url = await uploadPhoto(gymId, input.id, input.photo)
        } catch (err) {
          if (isNetworkError(err)) return queueIt()
          console.warn('member photo', err)
          photoFailed = true
        }
      }
      const { data, error } = await supabase.rpc('rpc_add_member', args)
      if (error) {
        if (isNetworkError(error)) return queueIt()
        throw error
      }
      return { ...(data as AddMemberResult), photoFailed }
    },
    onSuccess: (r) => {
      if (!r.offline) void qc.invalidateQueries({ queryKey: gymKeys.members(gymId) })
    },
  })
}

export function useUpdateMember(gymId: string, memberId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ values, photo }: { values: MemberUpdate; photo: File | null }) => {
      const update = { ...values }
      if (photo) update.photo_url = await uploadPhoto(gymId, memberId, photo)
      const { error } = await supabase.from('members').update(update).eq('id', memberId)
      if (error) throw error
    },
    onSuccess: () => invalidateMember(qc, gymId, memberId),
  })
}

function invalidateMember(qc: ReturnType<typeof useQueryClient>, gymId: string, memberId: string) {
  return Promise.all([
    qc.invalidateQueries({ queryKey: gymKeys.members(gymId) }),
    qc.invalidateQueries({ queryKey: gymKeys.member(gymId, memberId) }),
  ])
}

export function useSetMemberActive(gymId: string, memberId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (active: boolean) => {
      const { error } = await supabase.from('members').update({ active }).eq('id', memberId)
      if (error) throw error
    },
    onSuccess: () => invalidateMember(qc, gymId, memberId),
  })
}

/** "I will pay on 1 Jan" (null removes it). */
export function useSetPayBy(gymId: string, memberId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (date: string | null) => {
      const { error } = await supabase.rpc('rpc_set_pay_by', {
        p_member_id: memberId,
        p_date: date,
      })
      if (error) throw error
    },
    onSuccess: () =>
      Promise.all([
        invalidateMember(qc, gymId, memberId),
        qc.invalidateQueries({ queryKey: [...gymKeys.all(gymId), 'messages'] }),
      ]),
  })
}

export function useRegenerateCardToken(gymId: string, memberId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc('rpc_regenerate_card_token', {
        p_member_id: memberId,
      })
      if (error) throw error
      return data
    },
    onSuccess: () => invalidateMember(qc, gymId, memberId),
  })
}

export function useFreeze(gymId: string, memberId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (v: { membershipId: string; from: string; to: string; reason: string }) => {
      const { error } = await supabase.rpc('rpc_freeze', {
        p_membership_id: v.membershipId,
        p_from: v.from,
        p_to: v.to,
        p_reason: v.reason || null,
      })
      if (error) throw error
    },
    onSuccess: () => invalidateMember(qc, gymId, memberId),
  })
}

export function useUnfreeze(gymId: string, memberId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (freezeId: string) => {
      const { data, error } = await supabase.rpc('rpc_unfreeze', { p_freeze_id: freezeId })
      if (error) throw error
      return data as { days_returned: number }
    },
    onSuccess: () => invalidateMember(qc, gymId, memberId),
  })
}

/** Adds the next membership + invoice (unpaid). Fees are collected in Phase 5's Collect fee. */
export function useRenew(gymId: string, memberId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (v: {
      planId: string
      startDate: string | null
      discount: number
      discountReason: string | null
    }) => {
      const { data, error } = await supabase.rpc('rpc_add_membership', {
        p_member_id: memberId,
        p_plan_id: v.planId,
        p_start_date: v.startDate,
        p_discount: v.discount,
        p_discount_reason: v.discountReason,
        p_id: crypto.randomUUID(),
      })
      if (error) throw error
      return data as { start_date: string; end_date: string }
    },
    onSuccess: () => invalidateMember(qc, gymId, memberId),
  })
}

export function useChangePlan(gymId: string, memberId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (v: {
      membershipId: string
      planId: string
      startDate: string | null
      discount: number
      discountReason: string | null
    }) => {
      const { data, error } = await supabase.rpc('rpc_change_plan', {
        p_membership_id: v.membershipId,
        p_plan_id: v.planId,
        p_start_date: v.startDate,
        p_discount: v.discount,
        p_discount_reason: v.discountReason,
      })
      if (error) throw error
      return data
    },
    onSuccess: () => invalidateMember(qc, gymId, memberId),
  })
}

/** Referral tracking (Phase 8): who brought this member, and who they brought. */
export function useReferrals(gymId: string, memberId: string, referredBy: string | null) {
  return useQuery({
    queryKey: [...gymKeys.member(gymId, memberId), 'referrals', referredBy] as const,
    queryFn: async () => {
      const [by, brought] = await Promise.all([
        referredBy
          ? supabase.from('members').select('id, full_name').eq('id', referredBy).maybeSingle()
          : Promise.resolve({ data: null, error: null }),
        supabase
          .from('members')
          .select('id, full_name, join_date')
          .eq('referred_by', memberId)
          .order('join_date', { ascending: false }),
      ])
      if (by.error) throw by.error
      if (brought.error) throw brought.error
      return { by: by.data, brought: brought.data }
    },
  })
}
