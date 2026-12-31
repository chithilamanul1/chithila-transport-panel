import React from 'react'
import { twMerge } from 'tailwind-merge'

type Props = {
  title: string
  subtitle?: string
  /** The small blue line above the title, such as Home's date. */
  eyebrow?: string
  /** Buttons at the right; they drop below the title on a phone. */
  action?: React.ReactNode
  align?: 'left' | 'center'
}

export function PageHeader({ title, subtitle, eyebrow, action, align = 'left' }: Props) {
  const centered = align === 'center'
  return (
    <header
      className={twMerge(
        'mb-8 flex flex-col gap-4',
        centered ? 'items-center text-center' : 'sm:flex-row sm:items-start sm:justify-between'
      )}
    >
      <div className="min-w-0">
        {eyebrow && <p className="mb-2 text-xs font-semibold tracking-wider text-accent">{eyebrow}</p>}
        <h1
          className={twMerge(
            'w-fit max-w-full pb-1 text-3xl leading-tight font-semibold tracking-tight text-balance text-ink sm:text-4xl',
            centered && 'mx-auto'
          )}
        >
          {title}
        </h1>
        {subtitle && <p className="mt-1 text-base text-muted">{subtitle}</p>}
      </div>
      {action && <div className="flex shrink-0 flex-wrap items-center gap-2">{action}</div>}
    </header>
  )
}
