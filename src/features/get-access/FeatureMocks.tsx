import { Check, MessageCircle, ScanLine } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { BrandMark } from '@/components/brand/Logo'
import { Avatar } from '@/components/shared/Avatar'
import { StatusBadge } from '@/components/shared/StatusBadge'
import { formatRs } from '@/lib/format'

// Sample people for the illustrations only (not real members).
const SAMPLE = {
  ali: 'Ali Raza',
  hamza: 'Hamza Iqbal',
  usman: 'Usman Tariq',
  receiptNo: 'GYM-2026-0042',
}

const mockCard = 'rounded-card bg-surface p-4 shadow-card'

export function OwesMock() {
  const { t } = useTranslation()
  const rows = [
    {
      name: SAMPLE.hamza,
      status: 'pending' as const,
      label: t('getAccess.owes.due'),
      amount: 3000,
    },
    {
      name: SAMPLE.usman,
      status: 'overdue' as const,
      label: t('getAccess.owes.late'),
      amount: 8000,
    },
    { name: SAMPLE.ali, status: 'paid' as const, label: undefined, amount: 3000 },
  ]
  return (
    <div className={`${mockCard} flex flex-col gap-3`}>
      {rows.map((r) => (
        <div key={r.name} className="flex items-center gap-3">
          <Avatar name={r.name} size={36} />
          <div className="min-w-0 flex-1">
            <p lang="en" className="truncate text-body font-semibold text-ink">
              {r.name}
            </p>
            <StatusBadge status={r.status} label={r.label} />
          </div>
          <span className="text-body font-semibold text-ink num">{formatRs(r.amount)}</span>
        </div>
      ))}
      <p className="inline-flex items-center gap-1.5 self-start rounded-full bg-surface-2 px-3 py-1.5 text-caption font-semibold text-success">
        <Check size={14} aria-hidden="true" />
        {t('getAccess.owes.reminderSent')}
      </p>
    </div>
  )
}

/** Deterministic QR-like pattern (decorative). */
function FakeQr() {
  const n = 21
  const cells: { x: number; y: number }[] = []
  let seed = 7
  const finder = (x: number, y: number) =>
    (x < 7 && y < 7) || (x >= n - 7 && y < 7) || (x < 7 && y >= n - 7)
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      seed = (seed * 9301 + 49297) % 233280
      if (!finder(x, y) && seed / 233280 > 0.52) cells.push({ x, y })
    }
  }
  const finderBox = (x: number, y: number) => (
    <g key={`${x}-${y}`}>
      <rect x={x} y={y} width="7" height="7" rx="1.6" fill="currentColor" />
      <rect x={x + 1} y={y + 1} width="5" height="5" rx="1.1" fill="#fff" />
      <rect x={x + 2} y={y + 2} width="3" height="3" rx="0.8" fill="currentColor" />
    </g>
  )
  return (
    <svg viewBox={`0 0 ${n} ${n}`} className="size-28 text-brand-950" aria-hidden="true">
      {cells.map((c) => (
        <rect key={`${c.x}-${c.y}`} x={c.x} y={c.y} width="1" height="1" fill="currentColor" />
      ))}
      {finderBox(0, 0)}
      {finderBox(n - 7, 0)}
      {finderBox(0, n - 7)}
    </svg>
  )
}

export function QrMock() {
  const { t } = useTranslation()
  return (
    <div className={`${mockCard} flex items-center gap-4`}>
      <div className="rounded-tile bg-white p-2 ring-1 ring-border">
        <FakeQr />
      </div>
      <div className="flex min-w-0 flex-col gap-2">
        <StatusBadge status="checkedIn" label={t('getAccess.qr.checkedIn')} />
        <p lang="en" className="text-title text-ink">
          {SAMPLE.ali}
        </p>
        <p className="inline-flex items-center gap-1.5 text-caption text-ink-3">
          <ScanLine size={14} aria-hidden="true" />
          {t('getAccess.qr.streak')}
        </p>
      </div>
    </div>
  )
}

export function ReceiptMock() {
  const { t } = useTranslation()
  return (
    <div className={`${mockCard} flex flex-col gap-3`}>
      <div className="flex items-center justify-between gap-3">
        <span className="text-caption text-ink-3">{t('getAccess.receipts.receipt')}</span>
        <span dir="ltr" className="text-caption font-semibold text-ink num">
          {SAMPLE.receiptNo}
        </span>
      </div>
      <p className="font-display text-display-lg text-ink num">{formatRs(3000)}</p>
      <div className="flex items-center justify-between gap-3 border-t border-dashed pt-3">
        <StatusBadge status="paid" label={t('getAccess.receipts.paidBy')} />
        <span className="btn-3d-whatsapp grid size-9 place-items-center rounded-full text-white">
          <MessageCircle size={16} aria-hidden="true" />
        </span>
      </div>
    </div>
  )
}

export function QuitMock() {
  const { t } = useTranslation()
  return (
    <div className={`${mockCard} flex items-center gap-3`}>
      <Avatar name={SAMPLE.ali} size={44} />
      <div className="min-w-0 flex-1">
        <p lang="en" className="text-title text-ink">
          {SAMPLE.ali}
        </p>
        <StatusBadge status="inactive" label={t('getAccess.quit.inactive')} />
      </div>
      <span className="btn-3d-whatsapp grid size-11 place-items-center rounded-full text-white">
        <MessageCircle size={20} aria-hidden="true" />
      </span>
    </div>
  )
}

export function HisaabMock() {
  const { t } = useTranslation()
  const rows = [
    { label: t('getAccess.hisaab.collected'), value: 248600, tone: 'text-ink' },
    { label: t('getAccess.hisaab.expenses'), value: -96000, tone: 'text-ink-2' },
  ]
  return (
    <div className="relative overflow-hidden rounded-card bg-gradient-hero p-4 text-white shadow-hero">
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -start-10 -top-10 size-32 rounded-full bg-white/15 blur-2xl"
      />
      <p className="relative text-micro text-white/70 uppercase">{t('getAccess.hisaab.profit')}</p>
      <p className="relative font-display text-display-lg num">{formatRs(152600)}</p>
      <div className="relative mt-3 grid grid-cols-2 gap-2 rounded-tile p-3 glass-panel">
        {rows.map((r) => (
          <div key={r.label}>
            <p className="text-caption text-white/70">{r.label}</p>
            <p className="text-title text-white num">{formatRs(r.value)}</p>
          </div>
        ))}
      </div>
    </div>
  )
}

export function BrandMock() {
  const { t } = useTranslation()
  return (
    <div className="mx-auto w-44 rounded-[30px] bg-ink p-2 shadow-card">
      <div className="flex flex-col items-center gap-2 rounded-[24px] bg-bg px-3 py-5">
        <BrandMark size={44} />
        <p lang="en" className="text-center text-body font-semibold text-ink">
          {t('getAccess.brand.sampleGym')}
        </p>
        <span className="h-2 w-20 rounded-full bg-surface-2" />
        <span className="h-2 w-14 rounded-full bg-surface-2" />
        <p className="mt-1 text-caption font-semibold text-ink-3">
          <span lang="en">English</span> · <span lang="ur">اردو</span>
        </p>
      </div>
    </div>
  )
}
