import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toStoragePhonePK } from '@/lib/format'
import { membersWithPhone, useTemplates } from './api'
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
