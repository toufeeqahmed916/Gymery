import { Check, Copy, ImagePlus, MessageCircle } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Avatar } from '@/components/shared/Avatar'
import { StatusBadge, type Status } from '@/components/shared/StatusBadge'
import { Button } from '@/components/ui/button'
import { Sheet } from '@/components/ui/dialog'
import { APP_URL } from '@/lib/env'
import { openWhatsApp } from '@/lib/whatsapp'
import type { Credentials } from './api'
import type { AdminGymStatus } from './status'

// ---------------------------------------------------------------- status

const badgeFor: Record<AdminGymStatus, Status> = {
  active: 'active',
  expiring: 'expiring',
  read_only: 'expired',
  suspended: 'frozen',
  demo: 'trial',
}

export function AdminStatusBadge({ status }: { status: AdminGymStatus }) {
  const { t } = useTranslation()
  return <StatusBadge status={badgeFor[status]} label={t(`admin.status.${status}`)} />
}

// ---------------------------------------------------------------- credentials

/**
 * Shows the owner's email + temporary password ONCE, with copy and
 * "Send on WhatsApp" (wa.me, pre-filled) — §2 onboarding step 6.
 */
export function CredentialsSheet({
  credentials,
  kind,
  onClose,
}: {
  credentials: Credentials | null
  kind: 'created' | 'reset'
  onClose: () => void
}) {
  const { t } = useTranslation()
  const [copied, setCopied] = useState(false)
  const loginUrl = `${APP_URL}/login`

  useEffect(() => {
    if (!copied) return
    const id = setTimeout(() => setCopied(false), 2000)
    return () => clearTimeout(id)
  }, [copied])

  if (!credentials) return null

  const message = t(
    kind === 'created' ? 'admin.created.waMessage' : 'admin.created.resetWaMessage',
    {
      name: credentials.owner_name ?? '',
      gym: credentials.gym_name,
      url: loginUrl,
      email: credentials.email,
      password: credentials.temp_password,
      interpolation: { escapeValue: false }, // copied by the owner: no invisible marks
    },
  )

  const copy = async () => {
    await navigator.clipboard.writeText(message)
    setCopied(true)
  }

  const rows = [
    { label: t('auth.email'), value: credentials.email },
    { label: t('admin.created.tempPassword'), value: credentials.temp_password, mono: true },
    { label: t('admin.created.signInLink'), value: loginUrl },
  ]

  return (
    <Sheet
      open
      onClose={onClose}
      title={t(kind === 'created' ? 'admin.created.title' : 'admin.created.resetTitle')}
    >
      <p className="text-body text-ink-2">{t('admin.created.body')}</p>
      <dl className="flex flex-col gap-2 rounded-tile bg-surface-2 p-4">
        {rows.map((r) => (
          <div key={r.label} className="flex flex-col gap-0.5">
            <dt className="text-caption text-ink-3">{r.label}</dt>
            <dd
              dir="ltr"
              className={
                r.mono
                  ? 'font-mono text-h2 font-semibold tracking-wider break-all text-ink select-all rtl:text-end'
                  : 'text-body font-semibold break-all text-ink rtl:text-end'
              }
            >
              {r.value}
            </dd>
          </div>
        ))}
      </dl>
      <div className="flex flex-col gap-3">
        {credentials.owner_phone && (
          <Button
            variant="whatsapp"
            size="lg"
            block
            onClick={() => openWhatsApp(credentials.owner_phone ?? '', message)}
          >
            <MessageCircle size={20} aria-hidden="true" />
            {t('admin.created.sendWa')}
          </Button>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Button variant="secondary" size="lg" onClick={() => void copy()}>
            {copied ? (
              <Check size={18} aria-hidden="true" />
            ) : (
              <Copy size={18} aria-hidden="true" />
            )}
            {copied ? t('common.copied') : t('common.copy')}
          </Button>
          <Button variant="secondary" size="lg" onClick={onClose}>
            {t('common.done')}
          </Button>
        </div>
      </div>
    </Sheet>
  )
}

// ---------------------------------------------------------------- logo

/** Picks an image; shows a preview. Compression happens on upload. */
export function LogoPicker({
  name,
  currentUrl,
  file,
  onChange,
  disabled,
  preview: showPreview = true,
}: {
  /** Hide the avatar when the page already shows the logo */
  preview?: boolean
  name: string
  currentUrl?: string | null
  file: File | null
  onChange: (file: File | null) => void
  disabled?: boolean
}) {
  const { t } = useTranslation()
  const preview = useMemo(() => (file ? URL.createObjectURL(file) : null), [file])
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview)
    },
    [preview],
  )

  const shown = preview ?? currentUrl ?? null

  return (
    <div className="flex items-center gap-4">
      {showPreview && <Avatar name={name || 'G'} src={shown} size={64} className="rounded-tile" />}
      <div className="flex flex-col gap-1">
        <label
          className={
            'btn-3d btn-3d-secondary inline-flex h-11 cursor-pointer items-center gap-2 self-start rounded-control px-4 text-body font-semibold focus-within:ring-2 focus-within:ring-brand-400' +
            (disabled ? ' pointer-events-none opacity-60' : '')
          }
        >
          <ImagePlus size={18} aria-hidden="true" />
          {shown ? t('admin.form.changeLogo') : t('admin.form.chooseLogo')}
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="sr-only"
            disabled={disabled}
            onChange={(e) => {
              onChange(e.target.files?.[0] ?? null)
              e.target.value = ''
            }}
          />
        </label>
        <p className="text-caption text-ink-3">{t('admin.form.logoHint')}</p>
        {file && (
          <button
            type="button"
            onClick={() => onChange(null)}
            className="self-start text-caption font-semibold text-ink-3 underline underline-offset-2"
          >
            {t('admin.form.removeLogo')}
          </button>
        )}
      </div>
    </div>
  )
}
