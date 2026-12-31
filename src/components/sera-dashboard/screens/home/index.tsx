'use client'

import React, { useCallback, useEffect, useState } from 'react'
import {
  CalendarDaysIcon,
  ChevronRightIcon,
  MessageCircleIcon,
  SparklesIcon,
  TruckIcon,
  UsersIcon,
  WalletIcon,
  type LucideIcon,
} from 'lucide-react'

import { AppShell, Badge, Card, Mascot, PageHeader, type ScreenProps } from '../../shared/kit'

type LiveSummary = {
  user?: { full_name?: string; username?: string; phone?: string | null }
  reminders?: Array<{ status?: string }>
  tasks?: Array<{ column_status?: string }>
  memories?: Array<unknown>
  expenseSummary?: { totalAmount?: number; monthName?: string }
  fleetSummary?: {
    totalPOs: number
    openPOs: number
    totalPasses: number
    activeVehicle: string
    activeHireStatus: string
  }
  learningStats?: {
    totalLearnedExamples: number
    fastPathSaves: number
    estimatedTokensSaved: number
  }
  systemStatus?: {
    openRouterConfigured: boolean
    evolutionConfigured: boolean
    brainModel: string
  }
}

function getColomboGreeting() {
  const now = new Date()
  const dateLabel = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Colombo',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  })
    .format(now)
    .toUpperCase()
  const hour = Number(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Colombo',
      hour: '2-digit',
      hour12: false,
    }).format(now)
  )
  const salutation = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'
  return { dateLabel, salutation }
}

export default function Home({ onNavigate }: ScreenProps) {
  const [live, setLive] = useState<LiveSummary | null>(null)
  const { dateLabel, salutation } = getColomboGreeting()

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/brain')
      if (!res.ok) return
      const data = await res.json()
      setLive(data)
    } catch (err) {
      console.warn('Failed loading home live summary:', err)
    }
  }, [])

  useEffect(() => {
    void load()
    const onRefresh = () => void load()
    window.addEventListener('sera:refresh', onRefresh)
    return () => window.removeEventListener('sera:refresh', onRefresh)
  }, [load])

  const name = live?.user?.full_name || live?.user?.username || 'Chithila'
  const pendingReminders = (live?.reminders || []).filter(
    (r) => r.status === 'PENDING' || r.status === 'NOTIFIED'
  ).length
  const openTasks = (live?.tasks || []).filter((t) => t.column_status !== 'DONE').length
  const monthExpense = Number(live?.expenseSummary?.totalAmount || 0)
  const waConnected = Boolean(live?.systemStatus?.evolutionConfigured)
  const aiConnected = Boolean(live?.systemStatus?.openRouterConfigured)

  const subtitle = live
    ? `${pendingReminders} pending reminder(s) • ${openTasks} open task(s) • ${(live.memories || []).length} saved memor${(live.memories || []).length === 1 ? 'y' : 'ies'}.`
    : 'Syncing your live workspace…'

  return (
    <AppShell route="/panel" onNavigate={onNavigate}>
      {(composer) => (
        <>
          <Mascot decorative className="mx-auto mb-6 w-20" />
          <PageHeader
            align="center"
            eyebrow={dateLabel}
            title={`${salutation}, ${name}.`}
            subtitle={subtitle}
          />

          {composer}

          <ul aria-label="Right now" className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Status
              icon={MessageCircleIcon}
              label="WhatsApp"
              detail={live?.user?.phone || 'Evolution API'}
              tag={
                <Badge tone={waConnected ? 'green' : 'red'}>
                  {waConnected ? 'Connected' : 'Check env'}
                </Badge>
              }
            />
            <Status
              icon={CalendarDaysIcon}
              label="Ammi's routine"
              detail="04:00 AM – 09:00 PM"
              tag={<Badge>Timetable</Badge>}
              onClick={() => onNavigate?.('/timetable')}
            />
            <Status
              icon={TruckIcon}
              label={live?.fleetSummary?.activeVehicle || 'WP PP-8993'}
              detail={
                live?.fleetSummary
                  ? `${live.fleetSummary.openPOs} open PO • ${live.fleetSummary.totalPasses} pass(es)`
                  : 'Loading fleet…'
              }
              tag={<Badge>Fleet</Badge>}
              onClick={() => onNavigate?.('/team')}
            />
            <Status
              icon={WalletIcon}
              label="Expenses"
              detail={`LKR ${monthExpense.toLocaleString('en-US', { minimumFractionDigits: 0 })}`}
              tag={<Badge tone={monthExpense > 0 ? 'amber' : 'green'}>{monthExpense > 0 ? 'This mo.' : 'Clean'}</Badge>}
              onClick={() => onNavigate?.('/expenses')}
            />
          </ul>

          <button
            type="button"
            onClick={() => onNavigate?.('/master')}
            className="mt-3 flex w-full items-center gap-3 rounded-2xl border border-line bg-surface/70 px-4 py-3 text-left transition-colors duration-150 hover:bg-tint"
          >
            <SparklesIcon className="size-[18px] shrink-0 text-accent" strokeWidth={1.8} />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium text-ink">
                Sera AI Brain • {aiConnected ? 'Live' : 'Offline'} ({live?.systemStatus?.brainModel || 'gemini-3.1-flash-lite'})
              </span>
              <span className="mt-0.5 block text-[13px] text-muted">
                {live?.learningStats
                  ? `${live.learningStats.totalLearnedExamples} learned patterns • ${live.learningStats.fastPathSaves} zero-credit hits (~${live.learningStats.estimatedTokensSaved.toLocaleString()} tokens saved)`
                  : 'Self-learning & credit-efficiency active'}
              </span>
            </span>
            <ChevronRightIcon className="size-4 shrink-0 text-muted" />
          </button>

          <button
            type="button"
            onClick={() => onNavigate?.('/tasks')}
            className="mt-2 flex w-full items-center gap-3 rounded-2xl px-4 py-3 text-left transition-colors duration-150 hover:bg-tint"
          >
            <UsersIcon className="size-[18px] shrink-0 text-accent" strokeWidth={1.8} />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium text-ink">Open tasks &amp; reminders</span>
              <span className="mt-0.5 block text-[13px] text-muted">
                View your live Kanban boards and WhatsApp-synced checklist items.
              </span>
            </span>
            <ChevronRightIcon className="size-4 shrink-0 text-muted" />
          </button>
        </>
      )}
    </AppShell>
  )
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
        <span className="mt-4 block truncate text-sm font-medium text-ink">{label}</span>
        <span className="mt-1 block truncate text-[13px] text-muted tabular-nums">{detail}</span>
      </Card>
    </li>
  )
}
