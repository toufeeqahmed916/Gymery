import { useId } from 'react'
import { cn } from '@/lib/cn'

/** Gymery mark: deep plum gradient tile with a dumbbell. Same art as public/logo.svg. */
export function BrandMark({ size = 40, className }: { size?: number; className?: string }) {
  const id = useId()
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      aria-hidden="true"
      className={cn('shrink-0', className)}
    >
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#6E2A7B" />
          <stop offset="0.5" stopColor="#35063E" />
          <stop offset="1" stopColor="#210228" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="18" fill={`url(#${id})`} />
      <g fill="#fff">
        <rect x="11" y="22" width="7" height="20" rx="3.5" />
        <rect x="19" y="18" width="7" height="28" rx="3.5" />
        <rect x="38" y="18" width="7" height="28" rx="3.5" />
        <rect x="46" y="22" width="7" height="20" rx="3.5" />
        <rect x="25" y="29" width="14" height="6" rx="3" />
      </g>
    </svg>
  )
}

/** Mark + "Gymery" wordmark. The wordmark is a brand name, kept in Latin script. */
export function Logo({ className, size = 36 }: { className?: string; size?: number }) {
  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      <BrandMark size={size} />
      <span lang="en" className="font-brand text-h2 font-bold text-ink">
        Gymery
      </span>
    </span>
  )
}
