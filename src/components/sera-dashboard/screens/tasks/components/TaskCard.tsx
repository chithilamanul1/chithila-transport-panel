import React from 'react'
import { motion } from 'framer-motion'
import { CheckIcon } from 'lucide-react'
import { twMerge } from 'tailwind-merge'

import { Badge } from '../../../shared/kit'

import { dueLabel, TODAY, type Task } from './data'

type Props = {
  task: Task
  dragging: boolean
  /** Shows where a dragged card would land. */
  dropAbove: boolean
  onOpen: () => void
  onToggleDone: () => void
  onDragStart: () => void
  onDragEnd: () => void
}

export function TaskCard({ task, dragging, dropAbove, onOpen, onToggleDone, onDragStart, onDragEnd }: Props) {
  const done = task.column === 'done'
  const late = !done && task.due !== '' && task.due < TODAY
  return (
    <motion.li
      layout="position"
      layoutId={task.id}
      transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}
      data-task={task.id}
      className="relative"
    >
      {dropAbove && <span className="absolute inset-x-2 -top-[5px] h-0.5 rounded-full bg-brand" />}
      <div
        draggable
        onDragStart={(e) => {
          e.dataTransfer.effectAllowed = 'move'
          e.dataTransfer.setData('text/plain', task.title)
          onDragStart()
        }}
        onDragEnd={onDragEnd}
        className={twMerge(
          'relative cursor-grab rounded-2xl border border-line bg-surface p-3 shadow-soft transition-[transform,box-shadow,opacity] duration-200 ease-strong hover:-translate-y-0.5 hover:shadow-lift active:cursor-grabbing motion-reduce:hover:translate-y-0',
          dragging && 'opacity-40'
        )}
      >
        <div className="flex items-start gap-2">
          {/* Not a <button>: Firefox will not start a drag from one. */}
          <div
            role="button"
            tabIndex={0}
            onClick={onOpen}
            onKeyDown={(e) => {
              if (e.key !== 'Enter' && e.key !== ' ') return
              e.preventDefault()
              onOpen()
            }}
            className={twMerge(
              'min-w-0 flex-1 text-sm leading-snug font-medium wrap-break-word outline-none after:absolute after:inset-0 after:rounded-2xl focus-visible:after:outline-2 focus-visible:after:outline-brand',
              done ? 'text-muted line-through' : 'text-ink'
            )}
          >
            {task.title}
          </div>
          <button
            type="button"
            aria-label={`${task.title}: done`}
            aria-pressed={done}
            onClick={onToggleDone}
            className="group relative z-10 -m-2 grid size-9 shrink-0 place-items-center rounded-full"
          >
            <span
              className={twMerge(
                'grid size-[18px] place-items-center rounded-full border-[1.5px] transition-colors duration-150',
                done
                  ? 'border-brand bg-brand text-white'
                  : 'border-slate-400 text-transparent group-hover:border-brand group-hover:text-accent'
              )}
            >
              <CheckIcon className="size-3" strokeWidth={3} />
            </span>
          </button>
        </div>

        {task.note && <p className="mt-1 text-xs leading-snug text-muted">{task.note}</p>}

        <div className="mt-3 flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
          <Badge tone={done ? 'neutral' : TONES[task.priority]} className="px-2">
            {task.priority}
          </Badge>
          {task.due && (
            <span className={twMerge('text-xs font-medium whitespace-nowrap', late ? 'text-danger' : 'text-muted')}>
              {late && <span className="sr-only">Overdue, </span>}
              {dueLabel(task.due)}
            </span>
          )}
        </div>
      </div>
    </motion.li>
  )
}

const TONES = { High: 'red', Medium: 'amber', Low: 'neutral' } as const
