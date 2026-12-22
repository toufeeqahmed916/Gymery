import { useQuery } from '@tanstack/react-query'
import { env } from '@/lib/env'
import type { Json, PaymentMethod } from '@/types/database'

/** Safe fields returned by get_member_card(token) through the member-card function (§7.4). */
export type MemberCard = {
  gym: {
    name: string
    logo_url: string | null
    timings: { open?: string; close?: string } | null
    weekly_off: number[] | null
    whatsapp_phone: string | null
    payment_accounts: string | null
    address: string | null
    city: string | null
    timezone: string | null
    receipt_footer: string | null
  }
  member: {
    full_name: string
    photo_url: string | null
    member_code: string
    join_date: string
    streak: number
    last_checkin_date: string | null
    status: string
  }
  membership: {
    plan_name: string
    start_date: string
    end_date: string
    days_left: number
    total_days: number
  } | null
  dues: number
  receipts: {
    receipt_no: string
    amount: number
    method: PaymentMethod
    paid_at: string
    description: string | null
    valid_till: string | null
  }[]
  // Phase 2 (migration 20261224001500): optional so an older RPC still renders.
  today?: string
  attendance?: string[]
  workout?: { name: string; days: Json } | null
  diet?: {
    name: string
    calories: number | null
    protein: number | null
    carbs: number | null
    fat: number | null
    meals: Json
  } | null
  progress?: {
    measured_on: string
    weight_kg: number | null
    body_fat: number | null
    waist: number | null
  }[]
  pt?: {
    name: string
    trainer: string | null
    sessions_total: number
    sessions_used: number
    end_date: string | null
  }[]
}

export class CardError extends Error {
  readonly kind: 'not_found' | 'rate_limited' | 'failed'
  constructor(kind: CardError['kind']) {
    super(kind)
    this.kind = kind
  }
}

// Plain fetch, not supabase-js: the card page never creates a session and stays small.
async function fetchCard(token: string): Promise<MemberCard> {
  const res = await fetch(`${env.VITE_SUPABASE_URL}/functions/v1/member-card`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: env.VITE_SUPABASE_ANON_KEY ?? '',
      Authorization: `Bearer ${env.VITE_SUPABASE_ANON_KEY ?? ''}`,
    },
    body: JSON.stringify({ token }),
  })
  if (res.status === 404) throw new CardError('not_found')
  if (res.status === 429) throw new CardError('rate_limited')
  if (!res.ok) throw new CardError('failed')
  return (await res.json()) as MemberCard
}

export function useMemberCard(token: string | undefined) {
  return useQuery({
    queryKey: ['member-card', token],
    enabled: !!token,
    staleTime: 5 * 60_000,
    retry: (count, err) => !(err instanceof CardError && err.kind === 'not_found') && count < 2,
    queryFn: () => fetchCard(token as string),
  })
}
