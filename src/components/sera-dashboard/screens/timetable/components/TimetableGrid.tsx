import React, { useState } from 'react'
import { twMerge } from 'tailwind-merge'

import { Tabs } from '../../../shared/kit'

import { DAYS, TODAY, TONES, type Block } from './schedule'

type Props = {
  plan: Block[]
  /** Marks the rows a re-balance changed. */
  showChanges: boolean
}

/** The whole week where there is room for it, one chosen day where there is not. */
export function TimetableGrid({ plan, showChanges }: Props) {
  const [day, setDay] = useState(TODAY)
  const onlyWide = (id: string) => (id === day ? '' : 'hidden @[680px]:table-cell')

  return (
    <div className="@container">
      <Tabs
        label="Day"
        options={DAYS.map(({ id, short }) => ({ value: id, label: short }))}
        value={day}
        onChange={setDay}
        className="mb-3 @[680px]:hidden"
      />
      <div className="-mx-2 rounded-3xl border border-line bg-surface p-1.5 shadow-soft @[680px]:mx-0 @[680px]:p-3">
        <table className="w-full table-fixed border-separate border-spacing-1.5">
          <caption className="sr-only">Ammi's timetable, Monday to Friday, 04:00 AM to 09:00 PM</caption>
          <thead>
            <tr>
              <th scope="col" className="w-20">
                <span className="sr-only">Time</span>
              </th>
              {DAYS.map(({ id, short, name, date, month }) => (
                <th
                  key={id}
                  scope="col"
                  aria-current={id === TODAY ? 'date' : undefined}
                  className={twMerge('h-12 px-2.5 text-left font-semibold', onlyWide(id))}
                >
                  <span className="flex items-center gap-2 text-sm">
                    <span
                      className={
                        id === TODAY
                          ? 'grid size-8 shrink-0 place-items-center rounded-full bg-brand-strong text-white'
                          : 'text-muted'
                      }
                    >
                      {date}
                    </span>
                    <span className="hidden @[680px]:inline">{id === TODAY ? 'Today' : short}</span>
                    <span className="@[680px]:hidden">
                      {name}, {month}
                    </span>
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {plan.map((block) => {
              const changed = showChanges && block.change
              return (
                <tr key={block.id} style={{ height: 56 + block.hours * 14 }}>
                  <th scope="row" className="py-2 pl-1.5 text-left align-top text-xs font-normal tabular-nums">
                    <span className="block font-semibold whitespace-nowrap text-ink">{block.start}</span>
                    <span className="mt-0.5 block whitespace-nowrap text-muted">
                      <span className="sr-only">to </span>
                      {block.end}
                    </span>
                    {changed && (
                      <span className="mt-1 block font-semibold whitespace-nowrap text-accent">{block.change}</span>
                    )}
                  </th>
                  {DAYS.map(({ id }) => (
                    <td
                      key={id}
                      className={twMerge(
                        'rounded-xl border px-2.5 py-2 align-top text-[15px] leading-[1.75] font-medium wrap-break-word @[680px]:text-[13px]',
                        TONES[block.tone],
                        changed && 'outline-2 outline-brand',
                        onlyWide(id)
                      )}
                    >
                      <span lang="si">
                        {block.emoji} {block.text}
                      </span>
                      {block.focus && (
                        <span className="mt-1 block text-xs font-semibold text-violet-700">High Focus</span>
                      )}
                    </td>
                  ))}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
