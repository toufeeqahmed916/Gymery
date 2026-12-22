import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Building2,
  Dumbbell,
  Megaphone,
  Package,
  Users,
  Wrench,
  Zap,
  type LucideIcon,
} from 'lucide-react'
import { gymKeys } from '@/features/app/owner'
import { compressImage } from '@/lib/image'
import { supabase } from '@/lib/supabase'
import type { ExpenseCategory } from '@/types/database'

export const CATEGORIES: ExpenseCategory[] = [
  'rent',
  'electricity',
  'salaries',
  'equipment',
  'maintenance',
  'marketing',
  'other',
]

export const CATEGORY_ICONS: Record<ExpenseCategory, LucideIcon> = {
  rent: Building2,
  electricity: Zap,
  salaries: Users,
  equipment: Dumbbell,
  maintenance: Wrench,
  marketing: Megaphone,
  other: Package,
}

export const CATEGORY_COLORS: Record<ExpenseCategory, string> = {
  rent: 'var(--chart-1)',
  electricity: 'var(--chart-5)',
  salaries: 'var(--chart-2)',
  equipment: 'var(--chart-4)',
  maintenance: 'var(--chart-3)',
  marketing: 'var(--chart-6)',
  other: 'var(--ink-3)',
}

export const expenseKeys = {
  // under 'payments' so money changes refresh Insights / profit too
  all: (gymId: string) => [...gymKeys.all(gymId), 'payments', 'expenses'] as const,
  range: (gymId: string, from: string, to: string) =>
    [...gymKeys.all(gymId), 'payments', 'expenses', from, to] as const,
}

export function useExpenses(gymId: string, from: string, to: string) {
  return useQuery({
    queryKey: expenseKeys.range(gymId, from, to),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('expenses')
        .select('*')
        .eq('gym_id', gymId)
        .gte('spent_on', from)
        .lte('spent_on', to)
        .order('spent_on', { ascending: false })
        .order('created_at', { ascending: false })
      if (error) throw error
      return data.map((e) => ({ ...e, amount: Number(e.amount) }))
    },
  })
}

export type NewExpense = {
  id: string
  category: ExpenseCategory
  amount: number
  spent_on: string
  note: string | null
  receipt: File | null
}

export function useAddExpense(gymId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (input: NewExpense) => {
      let receipt_url: string | null = null
      let receiptFailed = false
      if (input.receipt) {
        try {
          const blob = await compressImage(input.receipt, 'screenshot')
          const path = `${gymId}/${input.id}.webp`
          const { error } = await supabase.storage
            .from('expense-receipts')
            .upload(path, blob, { contentType: blob.type, upsert: true })
          if (error) throw error
          receipt_url = path
        } catch (err) {
          console.warn('expense receipt', err)
          receiptFailed = true
        }
      }
      const { error } = await supabase.from('expenses').upsert({
        id: input.id,
        gym_id: gymId,
        category: input.category,
        amount: input.amount,
        spent_on: input.spent_on,
        note: input.note,
        receipt_url,
      })
      if (error) throw error
      return { receiptFailed }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: [...gymKeys.all(gymId), 'payments'] }),
  })
}

export function useDeleteExpense(gymId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (e: { id: string; receipt_url: string | null }) => {
      const { error } = await supabase.from('expenses').delete().eq('id', e.id)
      if (error) throw error
      if (e.receipt_url) {
        await supabase.storage.from('expense-receipts').remove([e.receipt_url])
      }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: [...gymKeys.all(gymId), 'payments'] }),
  })
}

/** Receipts are private: a short-lived link to look at one. */
export async function expenseReceiptUrl(path: string) {
  const { data, error } = await supabase.storage
    .from('expense-receipts')
    .createSignedUrl(path, 60 * 10)
  if (error) throw error
  return data.signedUrl
}
