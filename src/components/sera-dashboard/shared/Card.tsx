import React from 'react'
import { twMerge } from 'tailwind-merge'

type Props = {
  children: React.ReactNode
  className?: string
  /** Makes the whole card a button, and lifts it on hover. Never nest buttons inside. */
  onClick?: () => void
  /** Lifts on hover without being a button, for a card that holds its own controls. */
  lift?: boolean
}

export function Card({ children, className, onClick, lift = false }: Props) {
  const classes = twMerge(
    'block w-full rounded-3xl border border-line bg-surface p-5 text-left shadow-soft sm:p-6',
    (onClick || lift) &&
      'transition-[transform,box-shadow] duration-200 ease-strong hover:-translate-y-0.5 hover:shadow-lift motion-reduce:hover:translate-y-0',
    className
  )
  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={classes}>
        {children}
      </button>
    )
  }
  return <div className={classes}>{children}</div>
}
