import type { LucideIcon } from 'lucide-react'
import { useState } from 'react'
import { cn } from '@/lib/cn'

// Muted tints derived from the chart palette. Picked by a stable name hash.
const tints = [
  'bg-brand-100 text-brand-700 dark:bg-brand-900/60 dark:text-brand-200',
  'bg-[#FBEDE4] text-[#9A5527] dark:bg-[#3A2418] dark:text-[#EDB892]',
  'bg-[#E7F2ED] text-[#3D6E59] dark:bg-[#17291F] dark:text-[#9CCDB6]',
  'bg-[#F8F1DC] text-[#86691A] dark:bg-[#2E2610] dark:text-[#E2C878]',
  'bg-[#EAEEF6] text-[#4A5F8E] dark:bg-[#1A2033] dark:text-[#AFC0E6]',
  'bg-[#F6EAF7] text-[#874791] dark:bg-[#2C1830] dark:text-[#D9B0DF]',
] as const

function hash(text: string) {
  let h = 0
  for (const ch of text) h = (h * 31 + ch.charCodeAt(0)) | 0
  return Math.abs(h)
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/)
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? (parts.at(-1)?.[0] ?? '') : '')).toUpperCase()
}

export function Avatar({
  name,
  src,
  size = 40,
  className,
}: {
  name: string
  src?: string | null
  size?: number
  className?: string
}) {
  const style = { width: size, height: size, fontSize: Math.round(size * 0.36) }
  // Offline, or an expired photo link: fall back to initials, not a broken image.
  const [failed, setFailed] = useState<string | null>(null)
  if (src && src !== failed) {
    return (
      <img
        src={src}
        alt=""
        loading="lazy"
        decoding="async"
        onError={() => setFailed(src)}
        style={style}
        className={cn('shrink-0 rounded-full object-cover', className)}
      />
    )
  }
  return (
    <span
      aria-hidden="true"
      style={style}
      className={cn(
        'inline-grid shrink-0 place-items-center rounded-full font-semibold num',
        tints[hash(name) % tints.length],
        className,
      )}
    >
      {initials(name)}
    </span>
  )
}

/** Round tinted icon chip (36–40px). Pass a colour for category chips. */
export function IconChip({
  icon: Icon,
  color,
  size = 40,
  className,
}: {
  icon: LucideIcon
  color?: string
  size?: number
  className?: string
}) {
  return (
    <span
      aria-hidden="true"
      style={{
        width: size,
        height: size,
        ...(color
          ? { color, backgroundColor: `color-mix(in srgb, ${color} 12%, transparent)` }
          : {}),
      }}
      className={cn(
        'inline-grid shrink-0 place-items-center rounded-full',
        !color && 'bg-primary-soft text-accent-strong',
        className,
      )}
    >
      <Icon size={Math.round(size * 0.48)} strokeWidth={2} />
    </span>
  )
}
