import React from 'react'
import {
  CalendarDaysIcon,
  ChevronRightIcon,
  MessageCircleIcon,
  TruckIcon,
  UsersIcon,
  type LucideIcon,
} from 'lucide-react'

import { AppShell, Badge, Card, Mascot, PageHeader, type ScreenProps } from '../../shared/kit'

type Props = Partial<typeof args> & ScreenProps

export default function Home(props: Props) {
  const { date, greeting, whatsappConnected, ammiStatus, lorryStatus, onNavigate } = { ...args, ...props }
  return (
    <AppShell route="/panel" onNavigate={onNavigate}>
      {(composer) => (
        <>
          <Mascot decorative className="mx-auto mb-6 w-20" />
          <PageHeader
            align="center"
            eyebrow={date}
            title={greeting}
            subtitle="Nothing today. Good time to clear your head."
          />

          {composer}

          <ul aria-label="Right now" className="mt-3 grid gap-3 sm:grid-cols-3">
            <Status
              icon={MessageCircleIcon}
              label="WhatsApp"
              detail="0774139621 & 0711770186"
              tag={
                <Badge tone={whatsappConnected ? 'green' : 'red'}>{whatsappConnected ? 'Connected' : 'Offline'}</Badge>
              }
            />
            <Status
              icon={CalendarDaysIcon}
              label="Ammi's routine"
              detail={ammiStatus}
              tag={<Badge>Timetable</Badge>}
              onClick={() => onNavigate?.('/timetable')}
            />
            <Status
              icon={TruckIcon}
              label="Lorry WP PP-8993"
              detail={lorryStatus}
              tag={<Badge>Fleet</Badge>}
              onClick={() => onNavigate?.('/team')}
            />
          </ul>

          <button
            type="button"
            onClick={() => onNavigate?.('/tasks')}
            className="mt-3 flex w-full items-center gap-3 rounded-2xl px-4 py-3 text-left transition-colors duration-150 hover:bg-tint"
          >
            <UsersIcon className="size-[18px] shrink-0 text-accent" strokeWidth={1.8} />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium text-ink">Open loops with other people</span>
              <span className="mt-0.5 block text-[13px] text-muted">
                I'll tell you who's waiting for what and what's on you.
              </span>
            </span>
            <ChevronRightIcon className="size-4 shrink-0 text-muted" />
          </button>
        </>
      )}
    </AppShell>
  )
}

export const args = {
  date: 'THURSDAY 31 DECEMBER',
  greeting: 'Good morning, chithila.',
  whatsappConnected: true,
  ammiStatus: 'Sewing until 1:00 PM',
  lorryStatus: 'In transit with Bandara',
}

export const argTypes = {
  date: { control: 'text' },
  greeting: { control: 'text' },
  whatsappConnected: { control: 'boolean' },
  ammiStatus: { control: 'text' },
  lorryStatus: {
    control: 'select',
    options: ['In transit with Bandara', 'Loading at Hayleys', 'Parked'],
  },
}

type StatusProps = {
  icon: LucideIcon
  label: string
  detail: string
  tag: React.ReactNode
  onClick?: () => void
}

function Status({ icon: Icon, label, detail, tag, onClick }: StatusProps) {
  return (
    <li>
      <Card onClick={onClick} className="h-full rounded-2xl p-4 sm:p-4">
        <span className="flex items-center justify-between gap-2">
          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-field text-body">
            <Icon className="size-4" strokeWidth={1.8} />
          </span>
          {tag}
        </span>
        <span className="mt-4 block text-sm font-medium text-ink">{label}</span>
        <span className="mt-1 block text-[13px] text-muted tabular-nums">{detail}</span>
      </Card>
    </li>
  )
}
