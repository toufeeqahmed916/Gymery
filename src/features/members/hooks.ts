import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useOwnerGym } from '@/features/app/owner'
import { usePlans } from '@/features/plans/api'
import { formatDate, formatNumber, toStoragePhonePK } from '@/lib/format'
import { membersWithPhone, useTemplates, type MemberListRow } from './api'
import { isUnpaid } from './late'
import { cardLink, messageText } from './lib'

/** Welcome message with the member card link (§9 "Welcome" template, gym's own wording). */
export function useWelcomeText(gymId: string, gymName: string) {
  const { t, i18n } = useTranslation()
  const templates = useTemplates(gymId)
  return (memberName: string, token: string) =>
    messageText(templates.data, 'welcome', i18n.language, t('members.welcomeDefault'), {
      gym_name: gymName,
      member_name: memberName,
      card_link: cardLink(token),
    })
}

/**
 * What a member owes now: open dues, plus the plan's price when the plan ended and was not
 * renewed. The reminder uses the gym's own "Membership ended" / "Due fee" message.
 */
export function useFeeReminder() {
  const { t } = useTranslation()
  const { gym, settings } = useOwnerGym()
  const templates = useTemplates(gym.id)
  const plans = usePlans(gym.id)
  return (
    m: Pick<
      MemberListRow,
      'full_name' | 'status' | 'days_left' | 'end_date' | 'plan_name' | 'dues'
    >,
    planId?: string,
  ) => {
    const late = isUnpaid(m)
    const plan = plans.data?.find((p) => (planId ? p.id === planId : p.name === m.plan_name))
    const owed = m.dues + (late ? (plan?.price ?? 0) : 0)
    const amount = formatNumber(owed, settings.digit_grouping)
    const key = late ? 'overdue' : 'due_fee'
    const text = messageText(
      templates.data,
      key,
      settings.language === 'ur' ? 'ur' : 'en',
      t(`members.remindDefault.${key}`, { interpolation: { escapeValue: false } }),
      {
        member_name: m.full_name,
        gym_name: gym.name,
        plan: m.plan_name ?? '',
        end_date: m.end_date ? formatDate(m.end_date, 'd MMM yyyy') : '',
        days_left: m.days_left ?? '',
        amount,
        balance: amount,
        payment_accounts: settings.payment_accounts || gym.name,
      },
    )
    return { late, owed, text }
  }
}

/** Shows "Same phone as Ali Raza" — families may share one number, so it only warns. */
export function usePhoneDuplicate(gymId: string, excludeId?: string) {
  const [dupes, setDupes] = useState<string[]>([])
  const check = async (phone: string) => {
    const stored = toStoragePhonePK(phone)
    if (!stored) return setDupes([])
    try {
      const rows = await membersWithPhone(gymId, stored, excludeId)
      setDupes(rows.map((r) => r.full_name))
    } catch {
      setDupes([])
    }
  }
  return { dupes, check }
}
