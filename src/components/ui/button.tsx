import { cva, type VariantProps } from 'class-variance-authority'
import type { ButtonHTMLAttributes } from 'react'
import { cn } from '@/lib/cn'

/**
 * 3D tactile button: plum face, soft top highlight, darker bottom edge,
 * sinks 3px on press. Recipes live in globals.css (.btn-3d-*).
 */
const buttonVariants = cva(
  'btn-3d inline-flex shrink-0 items-center justify-center gap-2 font-semibold whitespace-nowrap outline-none select-none [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        primary: 'btn-3d-primary',
        secondary: 'btn-3d-secondary',
        whatsapp: 'btn-3d-whatsapp',
        onHero: 'btn-3d-onhero',
        /* Flat, for tertiary text actions only */
        ghost: 'text-accent-strong hover:bg-primary-soft',
      },
      size: {
        lg: 'h-[52px] rounded-control px-6 text-title',
        md: 'h-11 rounded-control px-4 text-body',
        sm: 'h-9 rounded-[12px] px-3 text-caption',
        icon: 'size-11 rounded-full',
        fab: 'size-14 rounded-full',
      },
      block: { true: 'w-full' },
    },
    defaultVariants: { variant: 'primary', size: 'md' },
  },
)

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> &
  VariantProps<typeof buttonVariants>

export function Button({
  className,
  variant,
  size,
  block,
  type = 'button',
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cn(buttonVariants({ variant, size, block }), className)}
      {...props}
    />
  )
}
