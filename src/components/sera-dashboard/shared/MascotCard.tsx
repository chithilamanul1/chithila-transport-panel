import React from 'react'

import { Card } from './Card'
import { Mascot } from './Mascot'

type Props = {
  title: string
  body?: string
  /** Usually one <Button>. */
  action?: React.ReactNode
}

/** Message on the left, Sera on a blush wash at the right. Heroes and empty states. */
export function MascotCard({ title, body, action }: Props) {
  return (
    <Card className="relative flex items-center justify-between gap-4 overflow-hidden sm:gap-8 sm:p-8">
      <div className="min-w-0 flex-1">
        <h2 className="text-lg font-semibold tracking-tight text-ink sm:text-xl">{title}</h2>
        {body && <p className="mt-1 max-w-md text-sm leading-relaxed text-muted sm:text-[15px]">{body}</p>}
        {action && <div className="mt-5 flex flex-wrap gap-2">{action}</div>}
      </div>
      <Mascot className="w-24 sm:w-40" />
    </Card>
  )
}
