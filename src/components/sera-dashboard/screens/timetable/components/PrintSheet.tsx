import React, { useEffect, useRef } from 'react'
import { PrinterIcon } from 'lucide-react'
import { createPortal } from 'react-dom'
import { twMerge } from 'tailwind-merge'

import { Button } from '../../../shared/kit'

import { DAYS, TONES, type Block } from './schedule'

/** The timetable as one landscape A4 page. Printing leaves everything else out. */
export function PrintSheet({ plan, onClose }: { plan: Block[]; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const closeRef = useRef(onClose)
  closeRef.current = onClose

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null
    ref.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeRef.current()
      if (e.key !== 'Tab' || !ref.current) return
      const buttons = ref.current.querySelectorAll('button')
      const first = buttons[0]
      const last = buttons[buttons.length - 1]
      const at = document.activeElement
      if (e.shiftKey && (at === first || at === ref.current)) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && at === last) {
        e.preventDefault()
        first.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      before?.focus()
    }
  }, [])

  return createPortal(
    <div
      ref={ref}
      id="timetable-print"
      role="dialog"
      aria-modal="true"
      aria-label="Print view"
      tabIndex={-1}
      className="fixed inset-0 z-50 flex flex-col bg-slate-200 font-sans text-ink outline-none print:static print:block print:bg-white"
    >
      <style>{PRINT_CSS}</style>
      <div className="flex shrink-0 items-center justify-between gap-3 border-b border-line bg-surface px-4 py-3 sm:px-6 print:hidden">
        <p className="text-sm font-semibold">Print view</p>
        <div className="flex gap-2">
          <Button variant="ghost" onClick={onClose}>
            Close
          </Button>
          <Button icon={PrinterIcon} onClick={() => window.print()}>
            Print
          </Button>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-8 print:overflow-visible print:p-0">
        <div className="mx-auto max-w-5xl bg-white p-4 shadow-lift sm:p-8 print:max-w-none print:p-0 print:shadow-none">
          <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4 print:mb-2">
            <h2 lang="si" className="text-lg leading-relaxed font-semibold">
              අම්මාගේ දෛනික කාලසටහන
            </h2>
            <p className="text-sm text-body">28 December to 1 January</p>
          </div>
          <table className="w-full table-fixed border-collapse">
            <thead>
              <tr className="text-left text-xs">
                <th scope="col" className="w-20 border border-slate-300 p-2">
                  Time
                </th>
                {DAYS.map(({ id, name }, i) => (
                  <th key={id} scope="col" className={twMerge('border border-slate-300 p-2', i > 0 && LATER_DAY)}>
                    {i === 0 ? (
                      <>
                        <span className="sm:hidden print:hidden">Monday to Friday</span>
                        <span className="hidden sm:inline print:inline">{name}</span>
                      </>
                    ) : (
                      name
                    )}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {plan.map((block) => (
                <tr key={block.id} className="break-inside-avoid">
                  <th
                    scope="row"
                    className="border border-slate-300 p-2 text-left align-top text-xs leading-relaxed font-semibold whitespace-nowrap tabular-nums"
                  >
                    {block.start}
                    <span className="block font-normal text-body">{block.end}</span>
                  </th>
                  {DAYS.map(({ id }, i) => (
                    <td
                      key={id}
                      lang="si"
                      className={twMerge(
                        'border p-2 align-top text-sm leading-[1.7] sm:text-xs sm:leading-[1.7] print:py-1 print:text-[11px]',
                        TONES[block.tone],
                        'border-slate-300',
                        i > 0 && LATER_DAY
                      )}
                    >
                      {block.emoji} {block.text}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>,
    document.body
  )
}

/** Every weekday is the same, so a phone shows them as one column. Paper always gets all five. */
const LATER_DAY = 'hidden sm:table-cell print:table-cell'

const PRINT_CSS = `@media print {
  @page { size: A4 landscape; margin: 10mm; }
  body > *:not(#timetable-print) { display: none !important; }
  #timetable-print * { print-color-adjust: exact; -webkit-print-color-adjust: exact; }
}`
