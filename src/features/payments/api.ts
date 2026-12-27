import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fromZonedTime } from 'date-fns-tz'
import { gymKeys } from '@/features/app/owner'
import { GYM_TIMEZONE, todayPK } from '@/lib/format'
import { compressImage } from '@/lib/image'
import { enqueue, isNetworkError } from '@/offline/queue'
import { supabase } from '@/lib/supabase'
import type { InvoiceStatus, InvoiceType, PaymentMethod, Tables } from '@/types/database'

export type Payment = Tables<'payments'>
export type Invoice = Tables<'invoices'>

/** What rpc_collect_payment / rpc_void_payment return (payment_result, 0400 + 1200). */
export type PaymentResult = {
  payment: Payment
  member: {
    id: string
    full_name: string
    phone: string | null
    card_token: string
    member_code: string
  }
  invoice_balance: number | null
  invoice_status: InvoiceStatus | null
  invoice: { id: string; type: InvoiceType; description: string | null; amount_due: number } | null
  paid_membership: {
    membership_id: string
    plan_name: string
    start_date: string
    end_date: string
  } | null
  member_balance: number
  membership: { plan_name: string; end_date: string; days_left: number } | null
  replayed: boolean
}

export const paymentKeys = {
  all: (gymId: string) => [...gymKeys.all(gymId), 'payments'] as const,
  month: (gymId: string, month: string) => [...paymentKeys.all(gymId), month] as const,
  dues: (gymId: string) => [...gymKeys.all(gymId), 'dues'] as const,
  memberInvoices: (gymId: string, memberId: string) =>
    [...gymKeys.all(gymId), 'invoices', memberId] as const,
  proof: (gymId: string, path: string) => [...gymKeys.all(gymId), 'proof', path] as const,
}

/** `yyyy-MM` → the month's start and the next month's start, as Pakistan-time instants. */
export function monthRange(month: string): { from: string; to: string } {
  const [y, m] = month.split('-').map(Number) as [number, number]
  const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`
  return {
    from: fromZonedTime(`${month}-01T00:00:00`, GYM_TIMEZONE).toISOString(),
    to: fromZonedTime(`${next}-01T00:00:00`, GYM_TIMEZONE).toISOString(),
  }
}

/** A picked `yyyy-MM-dd`: today → now; another day → midday that day (Pakistan time). */
export function paidAtFor(date: string): string | null {
  if (!date || date === todayPK()) return null
  return fromZonedTime(`${date}T12:00:00`, GYM_TIMEZONE).toISOString()
}

// ---------------------------------------------------------------- reads

/** Every payment of one month (voided too: they stay in history, §8). */
export function usePayments(gymId: string, month: string) {
  return useQuery({
    queryKey: paymentKeys.month(gymId, month),
    queryFn: async () => {
      const { from, to } = monthRange(month)
      const { data, error } = await supabase
        .from('payments')
        .select('*')
        .eq('gym_id', gymId)
        .gte('paid_at', from)
        .lt('paid_at', to)
        .order('paid_at', { ascending: false })
        .order('receipt_no', { ascending: false })
      if (error) throw error
      return data
    },
  })
}

/** Invoices still owed (for the Pending tab and dues totals). */
export function useOpenInvoices(gymId: string) {
  return useQuery({
    queryKey: paymentKeys.dues(gymId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('invoices')
        .select('*')
        .eq('gym_id', gymId)
        .gt('balance', 0)
        .order('due_date')
      if (error) throw error
      return data
    },
  })
}

/** Invoice status for a set of payments (Paid / Partial filter). */
export function useInvoiceStatuses(gymId: string, ids: string[]) {
  const list = [...new Set(ids)].sort()
  return useQuery({
    queryKey: [...gymKeys.all(gymId), 'invoice-status', list],
    enabled: list.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('invoices')
        .select('id, status, description, type')
        .in('id', list)
      if (error) throw error
      return Object.fromEntries(data.map((i) => [i.id, i]))
    },
  })
}

/** One member's open invoices (Collect fee "pay dues"). */
export function useMemberOpenInvoices(gymId: string, memberId: string | null) {
  return useQuery({
    queryKey: paymentKeys.memberInvoices(gymId, memberId ?? ''),
    enabled: !!memberId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('invoices')
        .select('*')
        .eq('member_id', memberId as string)
        .gt('balance', 0)
        .order('due_date')
      if (error) throw error
      return data
    },
  })
}

/** Last day of the member's latest plan (also one that has not started yet). */
export function useLastEndDate(gymId: string, memberId: string | null) {
  return useQuery({
    queryKey: [...gymKeys.member(gymId, memberId ?? ''), 'lastEnd'] as const,
    enabled: !!memberId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('memberships')
        .select('end_date')
        .eq('member_id', memberId as string)
        .neq('status', 'cancelled')
        .order('end_date', { ascending: false })
        .limit(1)
      if (error) throw error
      return data[0]?.end_date ?? null
    },
  })
}

/** Payment screenshots are private: a short-lived signed URL to view one. */
export function useProofUrl(gymId: string, path: string | null) {
  return useQuery({
    queryKey: paymentKeys.proof(gymId, path ?? ''),
    enabled: !!path,
    staleTime: 50 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.storage
        .from('payment-proofs')
        .createSignedUrl(path as string, 60 * 60)
      if (error) throw error
      return data.signedUrl
    },
  })
}

// ---------------------------------------------------------------- writes

export type CollectInput = {
  /** Client id: a double tap (or a retry after a timeout) records one payment. */
  id: string
  memberId: string
  amount: number
  method: PaymentMethod
  invoiceId: string | null
  /** Renew this plan and pay against the new invoice, in one transaction. */
  planId: string | null
  discount: number
  discountReason: string | null
  /** Renewal only; null = continue from the old end date (the server works it out). */
  startDate: string | null
  date: string
  note: string
  screenshot: File | null
}

async function uploadProof(gymId: string, paymentId: string, file: File) {
  const blob = await compressImage(file, 'screenshot')
  const path = `${gymId}/${paymentId}.webp`
  const { error } = await supabase.storage
    .from('payment-proofs')
    .upload(path, blob, { contentType: 'image/webp', upsert: true })
  if (error) throw error
  return path
}

function invalidateMoney(qc: ReturnType<typeof useQueryClient>, gymId: string, memberId: string) {
  return Promise.all([
    qc.invalidateQueries({ queryKey: paymentKeys.all(gymId) }),
    qc.invalidateQueries({ queryKey: paymentKeys.dues(gymId) }),
    qc.invalidateQueries({ queryKey: [...gymKeys.all(gymId), 'dashboard'] }),
    qc.invalidateQueries({ queryKey: paymentKeys.memberInvoices(gymId, memberId) }),
    qc.invalidateQueries({ queryKey: gymKeys.members(gymId) }),
    qc.invalidateQueries({ queryKey: gymKeys.member(gymId, memberId) }),
  ])
}

export type CollectOutcome =
  { offline: true } | (PaymentResult & { offline?: false; proofFailed: boolean })

export function useCollectPayment(gymId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (input: CollectInput & { memberName: string }): Promise<CollectOutcome> => {
      const args = {
        p_id: input.id,
        p_member_id: input.memberId,
        p_amount: input.amount,
        p_method: input.method,
        p_invoice_id: input.invoiceId,
        p_plan_id: input.invoiceId ? null : input.planId,
        p_discount: input.discount,
        p_discount_reason: input.discountReason,
        p_paid_at: paidAtFor(input.date),
        p_note: input.note.trim() || null,
        p_screenshot_url: null as string | null,
        ...(input.startDate && { p_start_date: input.startDate }),
      }
      // No internet: keep it on the phone and send it later (§12). The client id makes the
      // replay safe even if the first attempt reached the server.
      const queueIt = async (): Promise<CollectOutcome> => {
        const file = input.screenshot
          ? await compressImage(input.screenshot, 'screenshot').catch(() => null)
          : null
        await enqueue({
          id: input.id,
          gymId,
          kind: 'payment',
          args: { ...args, p_paid_at: args.p_paid_at ?? new Date().toISOString() },
          label: input.memberName,
          file,
        })
        return { offline: true }
      }
      if (!navigator.onLine) return queueIt()

      let proofFailed = false
      if (input.screenshot) {
        try {
          args.p_screenshot_url = await uploadProof(gymId, input.id, input.screenshot)
        } catch (err) {
          if (isNetworkError(err)) return queueIt()
          console.warn('payment screenshot', err)
          proofFailed = true
        }
      }
      const { data, error } = await supabase.rpc('rpc_collect_payment', args)
      if (error) {
        if (isNetworkError(error)) return queueIt()
        throw error
      }
      return { ...(data as PaymentResult), proofFailed }
    },
    onSuccess: (r, input) => {
      if (!r.offline) void invalidateMoney(qc, gymId, input.memberId)
    },
  })
}

export function useVoidPayment(gymId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (v: { paymentId: string; memberId: string; reason: string }) => {
      const { data, error } = await supabase.rpc('rpc_void_payment', {
        p_payment_id: v.paymentId,
        p_reason: v.reason,
      })
      if (error) throw error
      return data as PaymentResult
    },
    onSuccess: (_d, v) => invalidateMoney(qc, gymId, v.memberId),
  })
}

/** Rebuilds a receipt for a payment already in the list (view / re-share). */
export async function fetchPaymentResult(paymentId: string): Promise<PaymentResult> {
  const { data: p, error } = await supabase
    .from('payments')
    .select('*')
    .eq('id', paymentId)
    .single()
  if (error) throw error
  const [member, invoice, current] = await Promise.all([
    supabase
      .from('members')
      .select('id, full_name, phone, card_token, member_code')
      .eq('id', p.member_id)
      .single(),
    p.invoice_id
      ? supabase.from('invoices').select('*').eq('id', p.invoice_id).single()
      : Promise.resolve({ data: null, error: null }),
    supabase.from('v_member_status').select('*').eq('id', p.member_id).maybeSingle(),
  ])
  if (member.error) throw member.error
  if (invoice.error) throw invoice.error
  if (current.error) throw current.error
  let paid: PaymentResult['paid_membership'] = null
  if (invoice.data?.membership_id) {
    const ms = await supabase
      .from('memberships')
      .select('id, start_date, end_date, plan_id')
      .eq('id', invoice.data.membership_id)
      .single()
    if (ms.error) throw ms.error
    const plan = await supabase.from('plans').select('name').eq('id', ms.data.plan_id).single()
    if (plan.error) throw plan.error
    paid = {
      membership_id: ms.data.id,
      plan_name: plan.data.name,
      start_date: ms.data.start_date,
      end_date: ms.data.end_date,
    }
  }
  const s = current.data
  return {
    payment: p,
    member: member.data,
    invoice_balance: invoice.data?.balance ?? null,
    invoice_status: invoice.data?.status ?? null,
    invoice: invoice.data
      ? {
          id: invoice.data.id,
          type: invoice.data.type,
          description: invoice.data.description,
          amount_due: invoice.data.amount_due,
        }
      : null,
    paid_membership: paid,
    member_balance: Number(s?.dues ?? 0),
    membership:
      s?.plan_name && s.end_date
        ? { plan_name: s.plan_name, end_date: s.end_date, days_left: s.days_left ?? 0 }
        : null,
    replayed: true,
  }
}
