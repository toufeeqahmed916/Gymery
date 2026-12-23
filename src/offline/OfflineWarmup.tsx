import { useEffect, useState } from 'react'
import { useAllTrainers, usePtPackages } from '@/features/trainers/api'
import { useMembers, useTemplates, useTrainers } from '@/features/members/api'
import { useExpenses } from '@/features/expenses/api'
import { periodRange, useInsights } from '@/features/insights/api'
import { useLeads } from '@/features/leads/api'
import { useMessageQueue } from '@/features/messages/api'
import { useOpenInvoices, usePayments } from '@/features/payments/api'
import { useAddons, usePlans } from '@/features/plans/api'
import { todayPK } from '@/lib/format'

/**
 * Loads the everyday lists once, a few seconds after the app opens, so they are
 * saved on the device and open offline even if nobody visited those pages today.
 */
export default function OfflineWarmup({ gymId, canWrite }: { gymId: string; canWrite: boolean }) {
  const [done, setDone] = useState(false)
  // Unmount afterwards: hidden lists must not refetch after every payment.
  useEffect(() => {
    const id = window.setTimeout(() => setDone(true), 30_000)
    return () => window.clearTimeout(id)
  }, [])
  return done ? null : <Loader gymId={gymId} canWrite={canWrite} />
}

function Loader({ gymId, canWrite }: { gymId: string; canWrite: boolean }) {
  const month = periodRange('month', todayPK())
  useInsights(gymId, month)
  useExpenses(gymId, month.from, month.to)
  useMembers(gymId)
  usePayments(gymId, todayPK().slice(0, 7))
  useOpenInvoices(gymId)
  usePlans(gymId)
  useAddons(gymId)
  useTemplates(gymId)
  useMessageQueue(gymId, canWrite)
  useLeads(gymId)
  useTrainers(gymId)
  useAllTrainers(gymId)
  usePtPackages(gymId)
  return null
}
