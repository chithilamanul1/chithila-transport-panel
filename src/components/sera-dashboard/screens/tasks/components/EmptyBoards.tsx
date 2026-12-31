import React from 'react'
import { ChevronRightIcon, HouseIcon, SparklesIcon, TruckIcon } from 'lucide-react'

import { Button, Card, MascotCard } from '../../../shared/kit'

import { BOARDS, type Task } from './data'

type Props = { onNew: () => void; onPick: (name: string, tasks: Task[]) => void }

/** Before the first board: Sera, and three boards to start from. */
export function EmptyBoards({ onNew, onPick }: Props) {
  return (
    <>
      <MascotCard
        title="You don't have any boards yet"
        body="Create one to see what's queued, what's for today and who you're waiting on."
        action={<Button onClick={onNew}>Create a board</Button>}
      />
      <h2 className="mt-8 mb-3 text-base font-semibold text-ink">Ideas to get started</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        {BOARDS.map((board, i) => {
          const { icon: Icon, about } = IDEAS[i]
          return (
            <Card key={board.id} onClick={() => onPick(board.name, board.tasks)} className="rounded-2xl p-4 sm:p-4">
              <span className="flex items-center gap-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand-soft text-accent">
                  <Icon className="size-[18px]" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-ink">{board.name}</span>
                  <span className="block text-sm text-muted">{about}</span>
                </span>
                <ChevronRightIcon className="size-4 shrink-0 text-muted" />
              </span>
            </Card>
          )
        })}
      </div>
    </>
  )
}

/** In the order of BOARDS. */
const IDEAS = [
  { icon: TruckIcon, about: 'Invoices, passes and the lorry' },
  { icon: SparklesIcon, about: 'Plans and fixes for the business' },
  { icon: HouseIcon, about: 'Errands and jobs around the house' },
]
