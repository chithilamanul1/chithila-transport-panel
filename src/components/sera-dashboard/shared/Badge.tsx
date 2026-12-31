import React from 'react'
import type { LucideIcon } from 'lucide-react'
import { twMerge } from 'tailwind-merge'

type Props = {
  tone?: keyof typeof TONES
  icon?: LucideIcon
  className?: string
  children: React.ReactNode
}

export function Badge({ tone = 'neutral', icon: Icon, className, children }: Props) {
  return (
    <span
      className={twMerge(
        'inline-flex w-fit shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs leading-none font-semibold whitespace-nowrap',
        TONES[tone],
        className
      )}
    >
      {Icon && <Icon className="size-3.5" />}
      {children}
    </span>
  )
}

const TONES = {
  neutral: 'bg-field text-body',
  blue: 'bg-brand-soft text-accent',
  green: 'bg-emerald-50 text-emerald-700',
  amber: 'bg-amber-50 text-amber-800',
  red: 'bg-red-50 text-red-700',
  purple: 'bg-violet-50 text-violet-700',
}
