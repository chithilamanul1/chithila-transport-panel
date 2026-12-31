import React from 'react'
import { addDays, format, isSameDay, startOfWeek } from 'date-fns'
import { motion } from 'framer-motion'
import { twMerge } from 'tailwind-merge'

import { MONDAY, TODAY, type Reminder } from './agenda'
import { DayDot } from './DayDot'

type Props = { selected: Date; reminders: Reminder[]; onSelect: (day: Date) => void }

export function WeekStrip({ selected, reminders, onSelect }: Props) {
  const start = startOfWeek(selected, MONDAY)
  return (
    <div role="group" aria-label="Days of the week" className="grid grid-cols-7">
      {Array.from({ length: 7 }, (_, i) => addDays(start, i)).map((day) => {
        const isToday = isSameDay(day, TODAY)
        const active = isSameDay(day, selected)
        return (
          <button
            key={day.toDateString()}
            type="button"
            aria-label={format(day, 'EEEE d MMMM')}
            aria-current={isToday ? 'date' : undefined}
            aria-pressed={active}
            onClick={() => onSelect(day)}
            className="group relative mx-auto flex w-full max-w-20 flex-col items-center gap-1.5 rounded-3xl pt-3 pb-2.5"
          >
            {active && (
              <motion.span
                layoutId="agenda-day"
                transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
                className="absolute inset-0 rounded-3xl border border-line bg-surface shadow-soft"
              />
            )}
            <span
              className={twMerge(
                'relative text-[11px] font-medium sm:text-xs',
                isToday ? 'font-semibold text-accent' : 'text-muted'
              )}
            >
              {isToday ? 'TODAY' : format(day, 'EEE').toUpperCase()}
            </span>
            <span
              className={twMerge(
                'relative grid size-10 place-items-center rounded-full text-lg font-semibold text-ink tabular-nums transition-colors duration-150',
                isToday ? 'bg-brand text-white' : !active && 'group-hover:bg-tint'
              )}
            >
              {format(day, 'd')}
            </span>
            <DayDot day={day} reminders={reminders} />
          </button>
        )
      })}
    </div>
  )
}
