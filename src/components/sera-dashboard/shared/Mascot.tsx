import React from 'react'
import { twMerge } from 'tailwind-merge'

/** The product and the bot share one name. All copy that names it goes through this constant. */
export const BOT_NAME = 'Sera bot'

type Props = {
  /** Size it with a width class, e.g. "w-32". It is always square. */
  className?: string
  /** True when text beside it already says the same thing. */
  decorative?: boolean
}

/** The Sera bot app icon, cropped out of the logo sheet. */
export function Mascot({ className, decorative = false }: Props) {
  return (
    <span className={twMerge('relative block aspect-square w-32 shrink-0 overflow-hidden rounded-[28%] shadow-sm', className)}>
      <img
        src="/brand/sera-logo.jpg"
        alt={decorative ? '' : `${BOT_NAME}, a smiling cloud with two bows`}
        draggable={false}
        className="h-full w-full object-cover select-none"
      />
    </span>
  )
}
