import React from 'react'
import { isSameDay } from 'date-fns'
import { twMerge } from 'tailwind-merge'

import type { Reminder } from './agenda'

/** Amber when something critical is still open that day, blue for anything else. */
export function DayDot({ day, reminders }: { day: Date; reminders: Reminder[] }) {
  const open = reminders.filter((r) => !r.done && isSameDay(r.at, day))
  return (
    <span
      className={twMerge(
        'relative size-1.5 rounded-full',
        open.some((r) => r.critical) ? 'bg-amber-500' : open.length > 0 && 'bg-brand'
      )}
    >
      {open.length > 0 && <span className="sr-only">{open.length} to remember</span>}
    </span>
  )
}
