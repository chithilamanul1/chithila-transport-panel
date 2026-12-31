import React from 'react'
import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react'

import type { View } from './agenda'

type Props = { unit: View; label: string; detail?: string; onStep: (by: 1 | -1) => void }

export function PeriodNav({ unit, label, detail, onStep }: Props) {
  return (
    <div className="mx-auto mb-4 flex w-full max-w-sm items-center justify-between gap-2">
      <button type="button" aria-label={`Previous ${unit}`} onClick={() => onStep(-1)} className={ARROW}>
        <ChevronLeftIcon className="size-4" />
      </button>
      <p aria-live="polite" className="text-[15px] font-semibold whitespace-nowrap text-ink">
        {label}
        {detail && <span className="ml-1.5 font-normal text-muted">{detail}</span>}
      </p>
      <button type="button" aria-label={`Next ${unit}`} onClick={() => onStep(1)} className={ARROW}>
        <ChevronRightIcon className="size-4" />
      </button>
    </div>
  )
}

const ARROW =
  'grid size-10 shrink-0 place-items-center rounded-full border border-line bg-surface text-body shadow-soft transition-[background-color,color,transform] duration-150 ease-strong hover:bg-field hover:text-ink active:scale-95'
