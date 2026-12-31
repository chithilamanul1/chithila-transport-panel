import React from 'react'
import { eachDayOfInterval, format, isSameDay, isSameMonth, startOfMonth, startOfWeek } from 'date-fns'
import { twMerge } from 'tailwind-merge'

import { Card } from '../../../shared/kit'

import { MONDAY, rangeEnd, TODAY, type Reminder } from './agenda'
import { DayDot } from './DayDot'

type Props = { selected: Date; reminders: Reminder[]; onSelect: (day: Date) => void }

export function MonthGrid({ selected, reminders, onSelect }: Props) {
  const days = eachDayOfInterval({
    start: startOfWeek(startOfMonth(selected), MONDAY),
    end: rangeEnd('month', selected),
  })
  return (
    <Card className="px-2 py-4 sm:px-6 sm:py-5">
      <div className="grid grid-cols-7 gap-y-1">
        {days.slice(0, 7).map((day) => (
          <span key={day.getDay()} className="pb-1 text-center text-xs font-medium text-muted">
            {format(day, 'EEE')}
          </span>
        ))}
        {days.map((day) => {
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
              className="group flex flex-col items-center gap-0.5 rounded-2xl py-0.5"
            >
              <span
                className={twMerge(
                  'grid size-9 place-items-center rounded-full text-sm tabular-nums transition-colors duration-150',
                  isSameMonth(day, selected) ? 'font-medium text-ink' : 'text-muted',
                  isToday ? 'bg-brand font-semibold text-white' : 'group-hover:bg-field',
                  active && (isToday ? 'ring-4 ring-brand/20' : 'bg-brand-soft font-semibold text-accent ring-1 ring-brand')
                )}
              >
                {format(day, 'd')}
              </span>
              <DayDot day={day} reminders={reminders} />
            </button>
          )
        })}
      </div>
    </Card>
  )
}
