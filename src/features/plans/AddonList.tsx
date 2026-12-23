import { Pencil, Plus, ShoppingBag } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { EmptyState } from '@/components/shared/Misc'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { ConfirmSheet, Sheet } from '@/components/ui/dialog'
import { Field } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { useOwnerGym } from '@/features/app/owner'
import { FormError } from '@/features/auth/AuthShell'
import { cn } from '@/lib/cn'
import { errorMessage } from '@/lib/errors'
import { formatRs } from '@/lib/format'
import { useAddons, useDeleteAddon, useSaveAddon, type Addon } from './api'

/** Extras sold on top of a plan: locker, steam, protein shake … */
export function AddonList() {
  const { t } = useTranslation()
  const { gym, settings, readOnly } = useOwnerGym()
  const addons = useAddons(gym.id)
  const [editing, setEditing] = useState<Addon | 'new' | null>(null)

  if (addons.isPending) return <p className="text-body text-ink-3">{t('common.loading')}</p>
  if (addons.isLoadingError) return <FormError message={errorMessage(addons.error)} />

  const addButton = readOnly ? undefined : (
    <Button onClick={() => setEditing('new')}>
      <Plus size={18} aria-hidden="true" />
      {t('addons.add')}
    </Button>
  )

  return (
    <div className="flex flex-col gap-3">
      {addons.data.length === 0 ? (
        <Card>
          <EmptyState
            icon={ShoppingBag}
            title={t('addons.empty')}
            body={t('addons.emptyBody')}
            action={addButton}
          />
        </Card>
      ) : (
        <>
          <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {addons.data.map((a) => (
              <li key={a.id}>
                <Card
                  className={cn(
                    'flex items-center gap-3 p-4',
                    !a.active && 'bg-surface-2 shadow-none',
                  )}
                >
                  <span className="grid size-11 shrink-0 place-items-center rounded-full bg-primary-soft text-accent-strong">
                    <ShoppingBag size={20} aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p dir="auto" className="line-clamp-2 text-title break-words text-ink">
                      {a.name}
                    </p>
                    {!a.active && <p className="text-caption text-ink-3">{t('addons.off')}</p>}
                  </div>
                  <p className="font-brand text-h2 font-bold text-ink num">
                    {formatRs(a.price, settings.digit_grouping)}
                  </p>
                  {!readOnly && (
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => setEditing(a)}
                      aria-label={t('addons.editLabel', { name: a.name })}
                    >
                      <Pencil size={16} aria-hidden="true" />
                    </Button>
                  )}
                </Card>
              </li>
            ))}
          </ul>
          {addButton}
        </>
      )}
      {editing && (
        <AddonSheet addon={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />
      )}
    </div>
  )
}

function AddonSheet({ addon, onClose }: { addon: Addon | null; onClose: () => void }) {
  const { t } = useTranslation()
  const { gym } = useOwnerGym()
  const save = useSaveAddon(gym.id)
  const remove = useDeleteAddon(gym.id)
  const [name, setName] = useState(addon?.name ?? '')
  const [price, setPrice] = useState(addon ? String(addon.price) : '')
  const [active, setActive] = useState(addon?.active ?? true)
  const [errors, setErrors] = useState<{ name?: string; price?: string }>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [confirming, setConfirming] = useState(false)

  const submit = () => {
    const e: typeof errors = {}
    if (name.trim().length < 2) e.name = t('form.nameShort')
    if (!(Number(price) > 0)) e.price = t('form.amountInvalid')
    setErrors(e)
    if (Object.keys(e).length) return
    setFormError(null)
    save.mutate(
      { id: addon?.id, values: { name: name.trim(), price: Number(price), active } },
      {
        onSuccess: () => {
          toast.success(t('settings.saved'))
          onClose()
        },
        onError: (err) => setFormError(errorMessage(err)),
      },
    )
  }

  if (addon && confirming)
    return (
      <ConfirmSheet
        open
        onClose={() => setConfirming(false)}
        title={t('addons.deleteTitle')}
        body={t('addons.deleteBody', { name: addon.name })}
        confirmLabel={t('plans.delete')}
        danger
        pending={remove.isPending}
        onConfirm={() =>
          remove.mutate(addon.id, {
            onSuccess: () => {
              toast.success(t('addons.deleted'))
              onClose()
            },
            onError: (err) => toast.error(errorMessage(err)),
          })
        }
      />
    )

  return (
    <Sheet open onClose={onClose} title={addon ? t('addons.edit') : t('addons.add')}>
      <div className="flex flex-col gap-4">
        <Field
          label={t('addons.name')}
          placeholder={t('addons.namePlaceholder')}
          maxLength={80}
          value={name}
          error={errors.name}
          onChange={(e) => setName(e.target.value)}
        />
        <Field
          label={t('trainers.form.price')}
          inputMode="numeric"
          trailing={<span className="text-caption">Rs</span>}
          value={price}
          error={errors.price}
          onChange={(e) => setPrice(e.target.value.replace(/\D/g, '').slice(0, 9))}
        />
        {addon && (
          <div className="flex items-center justify-between gap-3">
            <span className="text-title text-ink">{t('addons.active')}</span>
            <Switch checked={active} onChange={setActive} label={t('addons.active')} />
          </div>
        )}
        {formError && <FormError message={formError} />}
        <Button size="lg" block disabled={save.isPending} onClick={submit}>
          {save.isPending ? t('settings.saving') : t('common.save')}
        </Button>
        {addon && (
          <Button variant="ghost" size="md" onClick={() => setConfirming(true)}>
            {t('plans.delete')}
          </Button>
        )}
      </div>
    </Sheet>
  )
}
