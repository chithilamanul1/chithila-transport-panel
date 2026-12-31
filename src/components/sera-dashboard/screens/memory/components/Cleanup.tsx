import React from 'react'

import { Button, Card, MascotCard } from '../../../shared/kit'

import { OLD_BEFORE, savedLabel, type Memory } from './memories'

type Props = { items: Memory[]; onKeep: (item: Memory) => void; onForget: (item: Memory) => void }

/** Asks about older items one by one. Favourites are never offered up. */
export function Cleanup({ items, onKeep, onForget }: Props) {
  const old = items.filter((item) => item.savedOn < OLD_BEFORE && !item.keep && !item.favourite)

  if (!old.length) {
    return (
      <MascotCard
        title="Nothing to clean up"
        body="When something has sat here for two weeks, I’ll ask if you still need it."
      />
    )
  }
  return (
    <>
      <p className="mb-4 text-[15px] text-body">Saved more than two weeks ago. Do you still need it?</p>
      <ul className="space-y-3">
        {old.map((item) => (
          <li key={item.id}>
            <Card className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <h2 className="text-[15px] font-semibold wrap-anywhere text-ink">{item.title}</h2>
                <p className="mt-1 text-sm text-muted">Saved {savedLabel(item.savedOn)}</p>
              </div>
              <div className="flex shrink-0 gap-2">
                <Button variant="secondary" onClick={() => onForget(item)}>
                  Forget it
                </Button>
                <Button variant="soft" onClick={() => onKeep(item)}>
                  Keep it
                </Button>
              </div>
            </Card>
          </li>
        ))}
      </ul>
    </>
  )
}
