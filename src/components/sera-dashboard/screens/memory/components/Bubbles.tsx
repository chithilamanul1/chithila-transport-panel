import React, { useState } from 'react'
import { twMerge } from 'tailwind-merge'

import { MascotCard } from '../../../shared/kit'

import { TOPICS, type Memory } from './memories'

type Props = { items: Memory[]; renderCard: (item: Memory) => React.ReactNode }

/** Topics as bubbles that grow with what they hold. Tap one to see inside. */
export function Bubbles({ items, renderCard }: Props) {
  const [picked, setPicked] = useState<string | null>(null)
  const bubbles = TOPICS.map((topic) => ({
    topic,
    count: items.filter((item) => item.topic === topic).length,
  })).filter(({ count }) => count > 0)
  const inside = items.filter((item) => item.topic === picked)

  if (!bubbles.length) {
    return <MascotCard title="No bubbles yet" body="Save something and it joins a bubble with others on its topic." />
  }
  return (
    <>
      <p className="text-[15px] text-body">What you’ve saved, grouped by topic. Tap a bubble to look inside.</p>
      <div className="flex flex-wrap items-center justify-center gap-4 py-8 sm:gap-6">
        {bubbles.map(({ topic, count }) => {
          const size = Math.min(112 + count * 16, 192)
          return (
            <button
              key={topic}
              type="button"
              aria-pressed={topic === picked}
              onClick={() => setPicked(topic === picked ? null : topic)}
              style={{ width: size, height: size }}
              className={twMerge(
                'flex flex-col items-center justify-center rounded-full border shadow-soft transition-[background-color,border-color,transform] duration-200 ease-strong hover:-translate-y-0.5 active:scale-[0.97]',
                topic === picked ? 'border-brand bg-brand-soft' : 'border-line bg-surface'
              )}
            >
              <span className="text-base font-semibold text-ink">{topic}</span>
              <span className="mt-0.5 text-sm text-muted">
                {count} {count === 1 ? 'item' : 'items'}
              </span>
            </button>
          )
        })}
      </div>
      {inside.length > 0 && <ul className="space-y-3">{inside.map(renderCard)}</ul>}
    </>
  )
}
