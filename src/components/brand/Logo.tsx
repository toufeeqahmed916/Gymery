import { useId } from 'react'
import { cn } from '@/lib/cn'

/** "G" barbell, traced from the founder's artwork. Files for sharing: public/brand/. */
const MARK =
  'M383 2L519 2L621 94L619 108L526 108L493 76L401 76L316 141L316 225L418 302L523 225L523 210L387 210L387 145L613 142L591 270L459 368L378 368L258 276L230 118ZM134 12L193 0L261 368L201 380ZM712 12L653 0L585 368L645 380ZM78 68L132 57L182 336L129 347L109 246L83 251L66 156L92 151ZM768 68L714 57L664 336L717 347L737 246L763 251L780 156L754 151ZM0 187L60 178L68 224L8 235ZM846 187L786 178L778 224L838 235Z'
const RATIO = 846 / 380

/** The logo alone, no background. Takes the text colour, so it works on light and dark. */
export function LogoMark({ height = 24, className }: { height?: number; className?: string }) {
  return (
    <svg
      width={Math.round(height * RATIO)}
      height={height}
      viewBox="0 0 846 380"
      aria-hidden="true"
      className={cn('shrink-0 text-brand-900 dark:text-white', className)}
    >
      <path fill="currentColor" d={MARK} />
    </svg>
  )
}

/** App-icon version: white logo on a deep plum tile. Same art as public/logo.svg. */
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
      <path fill="#fff" transform="translate(7.04 20.79) scale(0.059)" d={MARK} />
    </svg>
  )
}

/** Logo + "Gymery" wordmark. The wordmark is a brand name, kept in Latin script. */
export function Logo({
  className,
  height = 22,
  onDark = false,
}: {
  className?: string
  height?: number
  /** On the plum hero: white in both themes */
  onDark?: boolean
}) {
  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      <LogoMark height={height} className={onDark ? 'text-white' : undefined} />
      <span
        lang="en"
        className={cn('font-brand text-h2 font-bold', onDark ? 'text-white' : 'text-ink')}
      >
        Gymery
      </span>
    </span>
  )
}
