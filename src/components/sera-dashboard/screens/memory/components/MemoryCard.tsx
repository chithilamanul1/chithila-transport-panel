import React from 'react'
import { StarIcon } from 'lucide-react'
import { twMerge } from 'tailwind-merge'

import { Card } from '../../../shared/kit'

import { KINDS, savedLabel, type Memory } from './memories'

type Props = { item: Memory; onOpen: () => void; onFavourite: () => void }

export function MemoryCard({ item, onOpen, onFavourite }: Props) {
  const kind = KINDS.find(({ value }) => value === item.kind)!
  return (
    <Card lift className="relative flex items-start gap-4 p-4 sm:p-5">
      {item.kind === 'photo' && item.file ? (
        <img src={item.file.url} alt="" className="size-11 shrink-0 rounded-2xl object-cover" />
      ) : (
        <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-brand-soft text-accent">
          <kind.icon className="size-5" />
        </span>
      )}
      <div className="min-w-0 flex-1">
        <h3 className="text-[15px] leading-snug font-semibold text-ink">
          {/* The button covers the card, so the whole of it opens the item. */}
          <button
            type="button"
            onClick={onOpen}
            className="text-left wrap-anywhere after:absolute after:inset-0 after:rounded-3xl focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-brand"
          >
            {item.title}
          </button>
        </h3>
        {(item.body || item.url) && (
          <p className="mt-1 line-clamp-2 text-sm leading-relaxed wrap-anywhere text-body">{item.body || item.url}</p>
        )}
        <p className="mt-2 text-xs text-muted">
          {kind.name} · {item.topic} · {savedLabel(item.savedOn)}
        </p>
      </div>
      <button
        type="button"
        aria-label={`Favourite ${item.title}`}
        aria-pressed={item.favourite}
        onClick={onFavourite}
        className="relative z-10 -mt-1 -mr-1 grid size-10 shrink-0 place-items-center rounded-full text-muted transition-[background-color,transform] duration-150 ease-strong hover:bg-field active:scale-95"
      >
        <StarIcon className={twMerge('size-[18px]', item.favourite && 'fill-amber-400 text-amber-500')} />
      </button>
    </Card>
  )
}
