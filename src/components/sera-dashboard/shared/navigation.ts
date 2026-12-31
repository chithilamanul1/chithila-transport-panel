import {
  BellIcon,
  CalendarDaysIcon,
  BadgeCheckIcon,
  CircleCheckIcon,
  GraduationCapIcon,
  HouseIcon,
  LayersIcon,
  ListChecksIcon,
  ShieldCheckIcon,
  UsersIcon,
  WalletIcon,
  type LucideIcon,
} from 'lucide-react'

import { BOT_NAME } from './Mascot'

export type Route =
  | '/panel'
  | '/reminders'
  | '/timetable'
  | '/tasks'
  | '/lists'
  | '/expenses'
  | '/memory'
  | '/friends'
  | '/team'
  /** Opens the Team screen on its SLAF Passes tab. */
  | '/passes'
  | '/master'

/** `startNew` asks the screen to open with its "New …" modal already showing. */
export type Navigate = (route: Route, options?: { startNew?: boolean }) => void

/** Every screen takes these; the design passes them. */
export type ScreenProps = { onNavigate?: Navigate; startNew?: boolean }

export type NavItem = {
  route: Route
  label: string
  icon: LucideIcon
  badge?: string
  /** A pink count rather than a quiet name tag. */
  alert?: boolean
}

export const NAV_SECTIONS: { label?: string; items: NavItem[] }[] = [
  {
    items: [
      { route: '/panel', label: 'Home', icon: HouseIcon },
      { route: '/reminders', label: 'Agenda & reminders', icon: BellIcon },
      { route: '/timetable', label: 'Routines & Timetable', icon: CalendarDaysIcon, badge: 'Ammi' },
      { route: '/tasks', label: 'Tasks', icon: CircleCheckIcon },
      { route: '/lists', label: 'Lists', icon: ListChecksIcon },
      { route: '/expenses', label: 'Expenses', icon: WalletIcon },
      { route: '/memory', label: 'Memory', icon: LayersIcon },
    ],
  },
  {
    label: 'People & fleet',
    items: [
      { route: '/friends', label: 'Friends', icon: UsersIcon },
      { route: '/team', label: 'Team & Fleet', icon: BadgeCheckIcon },
      { route: '/passes', label: 'Air Force Passes', icon: ShieldCheckIcon },
    ],
  },
  {
    label: 'Learn',
    items: [
      { route: '/master', label: 'Master Sera bot', icon: GraduationCapIcon, badge: '1', alert: true },
    ],
  },
]

/** What the bottom bar suggests on each route. */
export const PLACEHOLDERS: Record<Route, string> = {
  '/panel': `Tell ${BOT_NAME} what you need`,
  '/reminders': `Ask ${BOT_NAME} for a reminder`,
  '/timetable': `Ask ${BOT_NAME} to change Ammi's day`,
  '/tasks': `Tell ${BOT_NAME} what needs doing`,
  '/lists': `Ask ${BOT_NAME} to start a list`,
  '/expenses': `Log, delete, or clear expenses`,
  '/memory': `Ask ${BOT_NAME} about something you saved`,
  '/friends': `Tell ${BOT_NAME} who to add`,
  '/team': `Ask ${BOT_NAME} about a PO or a driver`,
  '/passes': `Ask ${BOT_NAME} for a gate pass`,
  '/master': `Ask ${BOT_NAME} what she can do`,
}
