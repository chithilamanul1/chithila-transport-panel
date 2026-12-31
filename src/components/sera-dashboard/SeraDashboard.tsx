'use client'

import React, { useState } from 'react'
import type { Route } from './shared/navigation'

import HomeScreen from './screens/home'
import AgendaScreen from './screens/agenda'
import TimetableScreen from './screens/timetable'
import TasksScreen from './screens/tasks'
import ListsScreen from './screens/lists'
import ExpensesScreen from './screens/expenses'
import MemoryScreen from './screens/memory'
import FriendsScreen from './screens/friends'
import TeamScreen from './screens/team'
import MasterSeraBotScreen from './screens/master'

type NavOptions = {
  startNew?: boolean
  tab?: 'pos' | 'batta' | 'invoices' | 'passes'
}

type Props = {
  initialRoute?: Route
  onSwitchToClassicPortal?: () => void
}

export function SeraDashboard({ initialRoute = '/panel', onSwitchToClassicPortal }: Props) {
  const [currentRoute, setCurrentRoute] = useState<Route>(initialRoute)
  const [navOptions, setNavOptions] = useState<NavOptions | undefined>()

  const handleNavigate = (to: Route, options?: { startNew?: boolean }) => {
    setNavOptions(options)
    setCurrentRoute(to)
  }

  return (
    <div className="relative min-h-screen w-full bg-shell font-sans text-ink">
      {onSwitchToClassicPortal && (
        <div className="fixed top-3 left-1/2 z-50 -translate-x-1/2">
          <button
            type="button"
            onClick={onSwitchToClassicPortal}
            className="flex items-center gap-2 rounded-full border border-line bg-surface/90 px-3.5 py-1.5 text-xs font-semibold text-ink shadow-soft backdrop-blur-md transition-all hover:bg-field active:scale-95"
          >
            🚚 <span>Classic PO &amp; Transport View</span>
          </button>
        </div>
      )}

      {currentRoute === '/panel' && <HomeScreen onNavigate={handleNavigate} />}
      {currentRoute === '/reminders' && (
        <AgendaScreen onNavigate={handleNavigate} startNew={navOptions?.startNew} />
      )}
      {currentRoute === '/timetable' && <TimetableScreen onNavigate={handleNavigate} />}
      {currentRoute === '/tasks' && (
        <TasksScreen onNavigate={handleNavigate} startNew={navOptions?.startNew} />
      )}
      {currentRoute === '/lists' && (
        <ListsScreen onNavigate={handleNavigate} startNew={navOptions?.startNew} />
      )}
      {currentRoute === '/expenses' && (
        <ExpensesScreen onNavigate={handleNavigate} startNew={navOptions?.startNew} />
      )}
      {currentRoute === '/memory' && (
        <MemoryScreen onNavigate={handleNavigate} startNew={navOptions?.startNew} />
      )}
      {currentRoute === '/friends' && <FriendsScreen onNavigate={handleNavigate} />}
      {currentRoute === '/team' && (
        <TeamScreen onNavigate={handleNavigate} tab={navOptions?.tab || 'pos'} />
      )}
      {currentRoute === '/passes' && <TeamScreen onNavigate={handleNavigate} tab="passes" />}
      {currentRoute === '/master' && <MasterSeraBotScreen onNavigate={handleNavigate} />}
    </div>
  )
}

export default SeraDashboard
