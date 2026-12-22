import { CircleCheck, ReceiptText } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { WhatsAppButton } from '@/components/shared/Misc'
import { Button } from '@/components/ui/button'
import { Sheet } from '@/components/ui/dialog'
import { formatRs } from '@/lib/format'
import { useWelcomeText } from './hooks'

/** After "Save member": offer the welcome + member card on WhatsApp (§7.2.5). */
export function WelcomeSheet({
  gymId,
  gymName,
  member,
  receipts,
  balance,
  onClose,
  onAddAnother,
}: {
  gymId: string
  gymName: string
  member: { id: string; name: string; phone: string; token: string }
  receipts: string[]
  balance: number
  onClose: () => void
  onAddAnother: () => void
}) {
  const { t } = useTranslation()
  const welcome = useWelcomeText(gymId, gymName)
  return (
    <Sheet open onClose={onClose} title={t('members.added.title')}>
      <div className="flex items-center gap-3">
        <span className="grid size-12 place-items-center rounded-full bg-primary-soft text-success">
          <CircleCheck size={26} aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p dir="auto" className="truncate text-title text-ink">
            {member.name}
          </p>
          <p className="text-caption text-ink-3">{t('members.added.body')}</p>
        </div>
      </div>
      {(receipts.length > 0 || balance > 0) && (
        <ul className="flex flex-col gap-1.5 rounded-tile bg-surface-2 p-3 text-body text-ink-2">
          {receipts.map((r) => (
            <li key={r} className="flex items-center gap-2">
              <ReceiptText size={16} aria-hidden="true" />
              {t('members.added.receipt')} <span className="font-semibold text-ink num">{r}</span>
            </li>
          ))}
          {balance > 0 && (
            <li className="text-warning">
              {t('members.added.balance', { amount: formatRs(balance) })}
            </li>
          )}
        </ul>
      )}
      <WhatsAppButton
        block
        phone={member.phone}
        text={welcome(member.name, member.token)}
        label={t('members.added.sendWelcome')}
      />
      <div className="grid grid-cols-2 gap-3">
        <Button variant="secondary" size="lg" onClick={onAddAnother}>
          {t('members.added.another')}
        </Button>
        <Button size="lg" onClick={onClose}>
          {t('members.added.profile')}
        </Button>
      </div>
    </Sheet>
  )
}
