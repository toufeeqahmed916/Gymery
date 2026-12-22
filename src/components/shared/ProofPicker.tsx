import { Paperclip, X } from 'lucide-react'
import { useRef } from 'react'
import { useTranslation } from 'react-i18next'

/** Screenshot of a JazzCash / bank transfer, compressed to ≤ 300 KB on upload. */
export function ProofPicker({
  file,
  onChange,
}: {
  file: File | null
  onChange: (f: File | null) => void
}) {
  const { t } = useTranslation()
  const input = useRef<HTMLInputElement>(null)
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-caption text-ink-2">{t('fee.attach')}</span>
      {file ? (
        <div className="flex h-12 items-center gap-2 rounded-control bg-surface-2 ps-3 pe-1">
          <Paperclip size={16} aria-hidden="true" className="shrink-0 text-ink-3" />
          <span dir="auto" className="min-w-0 flex-1 truncate text-caption text-ink">
            {file.name}
          </span>
          <button
            type="button"
            onClick={() => onChange(null)}
            aria-label={t('payments.removeScreenshot')}
            className="grid size-10 place-items-center rounded-full text-ink-3 hover:bg-surface"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => input.current?.click()}
          className="btn-3d btn-3d-secondary inline-flex h-12 items-center justify-center gap-2 rounded-control px-3 text-caption font-semibold"
        >
          <Paperclip size={16} aria-hidden="true" />
          {t('payments.addScreenshot')}
        </button>
      )}
      <input
        ref={input}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          onChange(e.target.files?.[0] ?? null)
          e.target.value = ''
        }}
      />
    </div>
  )
}
