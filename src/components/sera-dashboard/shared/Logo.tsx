import React from 'react'

import { BOT_NAME, Mascot } from './Mascot'

/** The app icon, then the name. */
export function Logo() {
  return (
    <span className="inline-flex items-center gap-2">
      <Mascot decorative className="w-8" />
      <span className="text-lg font-bold tracking-tight whitespace-nowrap text-wordmark">{BOT_NAME}</span>
    </span>
  )
}
