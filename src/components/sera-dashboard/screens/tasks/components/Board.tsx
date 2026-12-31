import React, { useState } from 'react'
import { motion } from 'framer-motion'
import { PlusIcon } from 'lucide-react'
import { twMerge } from 'tailwind-merge'

import { TaskCard } from './TaskCard'
import { COLUMNS, type ColumnId, type Task } from './data'

type Props = {
  tasks: Task[]
  onMove: (id: string, column: ColumnId, beforeId?: string) => void
  onOpen: (task: Task) => void
  onAdd: (column: ColumnId) => void
}

export function Board({ tasks, onMove, onOpen, onAdd }: Props) {
  const [dragging, setDragging] = useState<string | null>(null)
  const [over, setOver] = useState<{ column: ColumnId; beforeId?: string } | null>(null)

  const endDrag = () => {
    setDragging(null)
    setOver(null)
  }

  return (
    <motion.div
      layoutScroll
      className="-mx-4 flex gap-3 overflow-x-auto px-4 pb-6 sm:-mx-8 sm:px-8 xl:mx-0 xl:overflow-visible xl:px-0"
    >
      {COLUMNS.map(({ id: column, label }) => {
        const cards = tasks.filter((t) => t.column === column)
        return (
          <section
            key={column}
            aria-label={label}
            onDragOver={(e) => {
              if (!dragging) return
              e.preventDefault()
              const beforeId = cardUnder(e, cards)
              if (over?.column !== column || over.beforeId !== beforeId) setOver({ column, beforeId })
            }}
            onDrop={(e) => {
              if (!dragging) return
              e.preventDefault()
              onMove(dragging, column, cardUnder(e, cards))
              endDrag()
            }}
            className={twMerge(
              'flex min-h-80 w-64 shrink-0 flex-col rounded-3xl p-2 ring-1 ring-transparent transition-shadow duration-150 ring-inset xl:w-auto xl:min-w-0 xl:flex-1 xl:shrink',
              column === 'today' ? 'bg-brand-soft' : 'bg-tint',
              over?.column === column && 'ring-brand/50'
            )}
          >
            <div className="flex h-9 items-center gap-2 pl-2">
              <h2
                className={twMerge(
                  'text-sm font-semibold whitespace-nowrap',
                  column === 'today' ? 'text-accent' : 'text-ink'
                )}
              >
                {label}
              </h2>
              <span className="text-xs font-medium text-body tabular-nums">{cards.length}</span>
              <button
                type="button"
                aria-label={`Add a task to ${label}`}
                onClick={() => onAdd(column)}
                className="ml-auto grid size-8 place-items-center rounded-full text-body transition-colors duration-150 hover:bg-surface hover:text-ink"
              >
                <PlusIcon className="size-4" />
              </button>
            </div>

            <ul className="mt-1 flex flex-1 flex-col gap-2">
              {cards.map((task) => (
                <TaskCard
                  key={task.id}
                  task={task}
                  dragging={dragging === task.id}
                  dropAbove={dragging !== task.id && over?.column === column && over.beforeId === task.id}
                  onOpen={() => onOpen(task)}
                  onToggleDone={() => onMove(task.id, column === 'done' ? 'today' : 'done')}
                  onDragStart={() => setDragging(task.id)}
                  onDragEnd={endDrag}
                />
              ))}
              {cards.length === 0 && (
                <li className="px-2 py-3 text-sm text-body">{column === 'today' ? 'All clear today' : 'Nothing here'}</li>
              )}
            </ul>
          </section>
        )
      })}
    </motion.div>
  )
}

/** The first card whose middle is below the pointer: a drop goes ahead of it. */
function cardUnder(e: React.DragEvent<HTMLElement>, cards: Task[]) {
  const items = e.currentTarget.querySelectorAll<HTMLElement>('[data-task]')
  const index = Array.from(items).findIndex((el) => {
    const box = el.getBoundingClientRect()
    return e.clientY < box.top + box.height / 2
  })
  return index === -1 ? undefined : cards[index]?.id
}
