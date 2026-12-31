import React, { useEffect, useState } from 'react'
import { endOfDay, format, isAfter, isSameDay } from 'date-fns'
import { PlusIcon } from 'lucide-react'

import {
  AppShell,
  Button,
  MascotCard,
  PageHeader,
  TabPanel,
  Tabs,
  type ScreenProps,
} from '../../shared/kit'

import { MonthGrid } from './components/MonthGrid'
import { NewReminderModal } from './components/NewReminderModal'
import { PeriodNav } from './components/PeriodNav'
import { ReminderCard } from './components/ReminderCard'
import { WeekStrip } from './components/WeekStrip'
import { dayName, periodLabel, rangeEnd, SEED, stepPeriod, TODAY, type Person, type Reminder, type View } from './components/agenda'

type Props = Partial<typeof args> & ScreenProps

export default function Agenda(props: Props) {
  const { view, state, title, onNavigate, startNew } = { ...args, ...props }
  return (
    <AppShell route="/reminders" onNavigate={onNavigate}>
      <Planner
        key={`${view}-${state}`}
        title={title}
        initialView={view as View}
        initialReminders={state === 'empty' ? [] : SEED}
        startNew={startNew}
        onNavigate={onNavigate}
      />
    </AppShell>
  )
}

type PlannerProps = ScreenProps & { title: string; initialView: View; initialReminders: Reminder[] }

function Planner({ title, initialView, initialReminders, startNew, onNavigate }: PlannerProps) {
  const [view, setView] = useState(initialView)
  const [selected, setSelected] = useState(TODAY)
  const [reminders, setReminders] = useState(initialReminders)
  const [adding, setAdding] = useState(startNew ?? false)

  useEffect(() => {
    async function loadReminders() {
      try {
        const res = await fetch('/api/brain')
        if (!res.ok) return
        const data = await res.json()
        if (data?.reminders && Array.isArray(data.reminders) && data.reminders.length > 0) {
          const mapped: Reminder[] = data.reminders.map((r: { id: string; title: string; remind_at: string; status: string; is_critical: boolean; target_phone?: string }) => {
            const isAmmi = (r.target_phone || '').includes('0774139621') || r.title.toLowerCase().includes('ammi')
            const isBandara = (r.target_phone || '').includes('0711770186') || r.title.toLowerCase().includes('bandara')
            const isPass = r.title.toLowerCase().includes('pass') || r.title.toLowerCase().includes('slaf')
            return {
              id: r.id,
              title: r.title,
              at: new Date(r.remind_at),
              person: (isAmmi ? 'Ammi' : isBandara ? 'Bandara' : 'Chithila') as Person,
              critical: Boolean(r.is_critical),
              chime: Boolean(r.is_critical),
              done: r.status === 'ACKNOWLEDGED',
              gatePass: isPass,
            }
          })
          // Merge avoiding duplicates by id
          setReminders((prev) => {
            const existingIds = new Set(mapped.map((m) => m.id))
            const filteredPrev = prev.filter((p) => !existingIds.has(p.id))
            return [...filteredPrev, ...mapped]
          })
        }
      } catch (err) {
        console.warn('Failed to load reminders from backend:', err)
      }
    }
    loadReminders()
  }, [])

  const sorted = [...reminders].sort((a, b) => a.at.getTime() - b.at.getTime())
  const onDay = (day: Date) => sorted.filter((r) => isSameDay(r.at, day))
  const today = onDay(selected)
  const later = sorted.filter((r) => isAfter(r.at, endOfDay(selected)) && !isAfter(r.at, rangeEnd(view, selected)))
  const laterDays = later.filter((r, i) => i === 0 || !isSameDay(r.at, later[i - 1].at)).map((r) => r.at)

  const update = async (id: string, change: Partial<Reminder>) => {
    setReminders((all) => all.map((r) => (r.id === id ? { ...r, ...change } : r)))
    if (change.done !== undefined) {
      try {
        await fetch('/api/brain', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'UPDATE_REMINDER',
            id,
            status: change.done ? 'ACKNOWLEDGED' : 'PENDING',
          }),
        })
      } catch (err) {
        console.warn('Failed to update reminder status in backend:', err)
      }
    }
  }

  const cards = (items: Reminder[]) => (
    <ul className="space-y-3">
      {items.map((reminder) => (
        <li key={reminder.id}>
          <ReminderCard
            reminder={reminder}
            onChange={(change) => update(reminder.id, change)}
            onOpenPass={() => onNavigate?.('/passes')}
          />
        </li>
      ))}
    </ul>
  )

  return (
    <>
      <PageHeader
        title={title}
        action={
          <Button icon={PlusIcon} onClick={() => setAdding(true)}>
            New reminder
          </Button>
        }
      />

      <div className="mb-6 flex items-center justify-between gap-3">
        <Tabs label="Calendar view" options={VIEWS} value={view} onChange={setView} />
        {!isSameDay(selected, TODAY) && (
          <Button variant="ghost" onClick={() => setSelected(TODAY)}>
            Today
          </Button>
        )}
      </div>

      <TabPanel tab={view}>
        <PeriodNav
          unit={view}
          {...periodLabel(view, selected)}
          onStep={(by) => setSelected(stepPeriod(view, selected, by))}
        />
        {view === 'week' && <WeekStrip selected={selected} reminders={reminders} onSelect={setSelected} />}
        {view === 'month' && <MonthGrid selected={selected} reminders={reminders} onSelect={setSelected} />}

        <div className="mt-8 space-y-8">
          {today.length === 0 && laterDays.length === 0 ? (
            <MascotCard
              title={isSameDay(selected, TODAY) ? 'Nothing today' : `Nothing on ${format(selected, 'EEEE d MMMM')}`}
              body="Tell me what to remember and when, and I'll nudge the right person."
              action={
                <Button icon={PlusIcon} onClick={() => setAdding(true)}>
                  New reminder
                </Button>
              }
            />
          ) : (
            <>
              <section>
                <DayHeading day={selected} />
                {today.length > 0 ? cards(today) : <p className="text-[15px] text-muted">Nothing to remember.</p>}
              </section>
              {laterDays.map((day) => (
                <section key={day.toDateString()}>
                  <DayHeading day={day} />
                  {cards(onDay(day))}
                </section>
              ))}
            </>
          )}
        </div>
      </TabPanel>

      <NewReminderModal
        open={adding}
        day={selected}
        onClose={() => setAdding(false)}
        onAdd={async (reminder) => {
          setReminders((all) => [...all, reminder])
          setSelected(reminder.at)
          setAdding(false)
          try {
            const targetPhone = reminder.person === 'Ammi' ? '0774139621' : reminder.person === 'Bandara' ? '0711770186' : null
            await fetch('/api/brain', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                action: 'CREATE_REMINDER',
                title: reminder.title,
                remindAt: reminder.at.toISOString(),
                isCritical: reminder.critical,
                targetPhone,
              }),
            })
          } catch (err) {
            console.warn('Failed to save reminder in backend:', err)
          }
        }}
      />
    </>
  )
}

function DayHeading({ day }: { day: Date }) {
  const name = dayName(day)
  return (
    <h2 className="mb-3 flex flex-wrap items-baseline gap-x-2 text-base font-semibold tracking-tight text-ink">
      {name ?? format(day, 'EEEE d MMMM')}
      {name && <span className="text-sm font-normal tracking-normal text-muted">{format(day, 'EEEE d MMMM')}</span>}
    </h2>
  )
}

const VIEWS: { value: View; label: string }[] = [
  { value: 'day', label: 'Day' },
  { value: 'week', label: 'Week' },
  { value: 'month', label: 'Month' },
]

export const args = {
  state: 'default',
  view: 'week',
  title: 'Agenda & reminders',
}

export const argTypes = {
  state: { control: 'radio', options: ['default', 'empty'] },
  view: { control: 'radio', options: ['day', 'week', 'month'] },
  title: { control: 'text' },
}
