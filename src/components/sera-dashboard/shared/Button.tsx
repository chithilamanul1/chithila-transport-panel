import React from 'react'
import type { LucideIcon } from 'lucide-react'
import { twMerge } from 'tailwind-merge'

type Props = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  /** primary: violet. secondary: outlined. soft: a violet tint. success: green, for WhatsApp. */
  variant?: 'primary' | 'secondary' | 'soft' | 'success' | 'ghost'
  size?: 'sm' | 'md'
  /** For "+ New …" pass PlusIcon and leave the plus out of the label. */
  icon?: LucideIcon
}

export function Button({ variant = 'primary', size = 'md', icon: Icon, className, children, ...rest }: Props) {
  return (
    <button
      type="button"
      {...rest}
      className={twMerge(
        'inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full font-semibold whitespace-nowrap transition-[background-color,color,transform] duration-150 ease-strong active:scale-[0.97] disabled:pointer-events-none disabled:opacity-50',
        size === 'sm' ? 'h-8 px-3 text-xs' : 'h-10 px-4 text-sm',
        VARIANTS[variant],
        className
      )}
    >
      {Icon && <Icon className="size-4 shrink-0" strokeWidth={2.2} />}
      {children}
    </button>
  )
}

const VARIANTS = {
  primary: 'bg-brand text-white shadow-soft hover:bg-brand-strong',
  secondary: 'border border-line bg-surface text-ink hover:bg-field',
  soft: 'bg-tint text-accent hover:bg-tint-strong',
  success: 'bg-success text-white shadow-soft hover:bg-emerald-800',
  ghost: 'text-body hover:bg-field hover:text-ink',
}
