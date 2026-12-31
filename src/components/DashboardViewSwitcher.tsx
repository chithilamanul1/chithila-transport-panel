'use client'

import React, { useState } from 'react'
import { SeraDashboard } from './sera-dashboard/SeraDashboard'
import { AdminDashboard } from './AdminDashboard'
import type { PublicPortalUser } from '@/lib/types'

export function DashboardViewSwitcher({ user, demoMode }: { user: PublicPortalUser; demoMode: boolean }) {
  const [view, setView] = useState<'sera' | 'classic'>('sera')

  if (view === 'sera') {
    return <SeraDashboard onSwitchToClassicPortal={() => setView('classic')} />
  }

  return (
    <div className="relative">
      <div className="fixed top-3 left-1/2 z-50 -translate-x-1/2">
        <button
          type="button"
          onClick={() => setView('sera')}
          className="flex items-center gap-2 rounded-full border border-purple-200 bg-white/95 px-4 py-1.5 text-xs font-semibold text-purple-900 shadow-md backdrop-blur-md transition-all hover:bg-purple-50 active:scale-95"
        >
          ☁️ <span>Back to Sera AI Dashboard</span>
        </button>
      </div>
      <AdminDashboard user={user} demoMode={demoMode} />
    </div>
  )
}
