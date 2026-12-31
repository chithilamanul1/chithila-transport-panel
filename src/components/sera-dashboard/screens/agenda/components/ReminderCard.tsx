import React from 'react'
import { format } from 'date-fns'
import { BellOffIcon, BellRingIcon, CheckIcon } from 'lucide-react'
import { twMerge } from 'tailwind-merge'

import { Badge, Button, Card } from '../../../shared/kit'

import { playChime, type Reminder } from './agenda'

type Props = {
  reminder: Reminder
  onChange: (change: Partial<Reminder>) => void
  onOpenPass: () => void
}

export function ReminderCard({ reminder, onChange, onOpenPass }: Props) {
  const { title, at, person, critical, chime, done, gatePass } = reminder
  const loud = critical && !done
  const kind = critical ? 'Critical' : person === 'Ammi' ? 'Family' : person === 'Bandara' ? 'Driver' : null
  const ChimeIcon = chime ? BellRingIcon : BellOffIcon

  return (
    <Card lift className={twMerge('flex items-start gap-3 sm:gap-4', loud && 'border-amber-300 bg-amber-50')}>
      <button
        type="button"
        role="checkbox"
        aria-checked={done}
        aria-label={`Done: ${title}`}
        onClick={() => onChange({ done: !done })}
        className="group -m-2 grid size-10 shrink-0 place-items-center rounded-full"
      >
        <span
          className={twMerge(
            'grid size-6 place-items-center rounded-full border-2 transition-colors duration-150',
            done
              ? 'border-success bg-success text-white'
              : loud
                ? 'border-amber-600 text-transparent group-hover:text-amber-700'
                : 'border-slate-400 text-transparent group-hover:border-brand group-hover:text-accent'
          )}
        >
          <CheckIcon className="size-3.5" strokeWidth={3} />
        </span>
      </button>

      <div className="min-w-0 flex-1">
        <h3
          className={twMerge(
            'font-semibold tracking-tight text-pretty',
            loud ? 'text-lg leading-snug sm:text-xl' : 'text-[15px] leading-6',
            done ? 'text-muted line-through' : 'text-ink'
          )}
        >
          {title}
        </h3>
        <div className={twMerge('mt-2 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm', loud ? 'text-amber-900' : 'text-muted')}>
          {kind && (
            <Badge tone={critical ? 'amber' : 'neutral'} className={loud ? 'bg-amber-300 text-amber-950' : undefined}>
              {kind}
            </Badge>
          )}
          <span className="tabular-nums">{format(at, 'hh:mm a')}</span>
          <span>For {person === 'Chithila' ? 'you' : person}</span>
        </div>
        {!done && (critical || gatePass) && (
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {gatePass && (
              <Button variant="secondary" className="border-amber-200" onClick={onOpenPass}>
                Open gate passes
              </Button>
            )}
            <Button
              variant="ghost"
              aria-pressed={chime}
              onClick={() => {
                if (!chime) playChime()
                onChange({ chime: !chime })
              }}
              className="text-amber-900 hover:bg-amber-100 hover:text-amber-950"
            >
              <ChimeIcon className="size-4" />
              {chime ? 'Chime on' : 'Chime off'}
            </Button>
          </div>
        )}
      </div>
    </Card>
  )
}
