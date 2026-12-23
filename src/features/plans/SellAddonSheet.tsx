import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Sheet } from '@/components/ui/dialog'
import { Field, SelectField } from '@/components/ui/input'
import { useOwnerGym } from '@/features/app/owner'
import { FormError } from '@/features/auth/AuthShell'
import { errorMessage } from '@/lib/errors'
import { formatRs } from '@/lib/format'
import { useAddons, useSellAddon } from './api'

/** Member profile → Sell add-on: adds it to the dues, then collect now or later. */
export function SellAddonSheet({
  member,
  onClose,
}: {
  member: { id: string; full_name: string }
  onClose: () => void
}) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { gym, settings } = useOwnerGym()
  const addons = useAddons(gym.id)
  const sell = useSellAddon(gym.id, member.id)
  const [saleId] = useState(() => crypto.randomUUID())
  const [addonId, setAddonId] = useState('')
  const [typedPrice, setPrice] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const active = addons.data?.filter((a) => a.active) ?? []
  const addon = active.find((a) => a.id === addonId) ?? active[0]
  const price = typedPrice ?? (addon ? String(addon.price) : '')

  const submit = (collect: boolean) => {
    if (!addon) return
    if (!(Number(price) > 0)) return setFormError(t('form.amountInvalid'))
    setFormError(null)
    sell.mutate(
      { id: saleId, addonId: addon.id, price: Number(price) },
      {
        onSuccess: (r) => {
          toast.success(t('pt.sold', { name: addon.name }))
          onClose()
          if (collect) void navigate(`/app/fee?member=${member.id}&invoice=${r.invoice_id}`)
        },
        onError: (e) => setFormError(errorMessage(e)),
      },
    )
  }

  return (
    <Sheet open onClose={onClose} title={t('addons.sellTitle', { name: member.full_name })}>
      {addons.isPending ? (
        <p className="text-body text-ink-3">{t('common.loading')}</p>
      ) : addons.isLoadingError ? (
        <FormError message={errorMessage(addons.error)} />
      ) : !addon ? (
        <div className="flex flex-col gap-3">
          <p className="text-body text-ink-2">{t('addons.noneToSell')}</p>
          <Button onClick={() => void navigate('/app/plans?tab=addons')}>{t('addons.add')}</Button>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <SelectField
            label={t('addons.one')}
            value={addon.id}
            onChange={(e) => {
              setAddonId(e.target.value)
              setPrice(null)
            }}
          >
            {active.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} · {formatRs(a.price, settings.digit_grouping)}
              </option>
            ))}
          </SelectField>
          <Field
            label={t('trainers.form.price')}
            inputMode="numeric"
            trailing={<span className="text-caption">Rs</span>}
            value={price}
            onChange={(e) => setPrice(e.target.value.replace(/\D/g, '').slice(0, 9))}
          />
          <p className="text-caption text-ink-3">{t('pt.duesHint')}</p>
          {formError && <FormError message={formError} />}
          <Button size="lg" block disabled={sell.isPending} onClick={() => submit(true)}>
            {t('pt.sellAndCollect', {
              amount: formatRs(Number(price || 0), settings.digit_grouping),
            })}
          </Button>
          <Button
            variant="secondary"
            size="md"
            disabled={sell.isPending}
            onClick={() => submit(false)}
          >
            {t('pt.sellOnly')}
          </Button>
        </div>
      )}
    </Sheet>
  )
}
