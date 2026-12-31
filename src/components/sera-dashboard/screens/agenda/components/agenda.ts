import {
  addDays,
  addMonths,
  addWeeks,
  differenceInCalendarWeeks,
  endOfDay,
  endOfMonth,
  endOfWeek,
  format,
  isSameDay,
  isSameMonth,
  isSameWeek,
  startOfMonth,
  startOfWeek,
} from 'date-fns'

export type View = 'day' | 'week' | 'month'
export type Person = 'Chithila' | 'Ammi' | 'Bandara'

export type Reminder = {
  id: string
  title: string
  at: Date
  person: Person
  critical: boolean
  /** Rings out loud rather than arriving quietly. */
  chime: boolean
  done: boolean
  /** Offers a way through to the gate passes. */
  gatePass?: boolean
}

export const MONDAY = { weekStartsOn: 1 } as const

/** Thursday 31 December, the day the whole dashboard is set on. */
export const TODAY = new Date(2026, 11, 31)

export const SEED: Reminder[] = [
  {
    id: 'gate-pass',
    title: 'SLAF Gate Pass for Bandara (WP PP-8993) tomorrow',
    at: new Date(2027, 0, 1, 6, 0),
    person: 'Bandara',
    critical: true,
    chime: true,
    done: false,
    gatePass: true,
  },
  {
    id: 'washing',
    title: 'Remind Ammi to check washing machine batch 2 at 07:00 AM',
    at: new Date(2027, 0, 1, 7, 0),
    person: 'Ammi',
    critical: false,
    chime: false,
    done: false,
  },
]

export function dayName(day: Date) {
  if (isSameDay(day, TODAY)) return 'Today'
  if (isSameDay(day, addDays(TODAY, 1))) return 'Tomorrow'
  if (isSameDay(day, addDays(TODAY, -1))) return 'Yesterday'
  return null
}

/** The last moment the view shows. */
export function rangeEnd(view: View, day: Date) {
  if (view === 'day') return endOfDay(day)
  return endOfWeek(view === 'week' ? day : endOfMonth(day), MONDAY)
}

export function periodLabel(view: View, day: Date): { label: string; detail?: string } {
  if (view === 'day') {
    const name = dayName(day)
    return name ? { label: name, detail: `(${format(day, 'd MMM')})` } : { label: format(day, 'EEE d MMM') }
  }
  if (view === 'month') return { label: format(day, 'MMMM yyyy') }

  const start = startOfWeek(day, MONDAY)
  const end = endOfWeek(day, MONDAY)
  const dates = `${format(start, isSameMonth(start, end) ? 'd' : 'd MMM')} – ${format(end, 'd MMM')}`
  const away = differenceInCalendarWeeks(day, TODAY, MONDAY)
  const name = { '-1': 'Last week', '0': 'This week', '1': 'Next week' }[String(away)]
  return name ? { label: name, detail: `(${dates})` } : { label: dates }
}

/** Lands on today when the new period holds it, otherwise on the period's first day. */
export function stepPeriod(view: View, day: Date, by: 1 | -1) {
  if (view === 'day') return addDays(day, by)
  if (view === 'week') {
    const next = addWeeks(day, by)
    return isSameWeek(next, TODAY, MONDAY) ? TODAY : startOfWeek(next, MONDAY)
  }
  const next = addMonths(day, by)
  return isSameMonth(next, TODAY) ? TODAY : startOfMonth(next)
}

/** Two soft bell notes, so turning the chime on lets you hear it. */
export function playChime() {
  try {
    const audio = new AudioContext()
    ;[880, 1318.5].forEach((pitch, i) => {
      const at = audio.currentTime + i * 0.16
      const tone = audio.createOscillator()
      const volume = audio.createGain()
      tone.frequency.value = pitch
      volume.gain.setValueAtTime(0.0001, at)
      volume.gain.exponentialRampToValueAtTime(0.12, at + 0.02)
      volume.gain.exponentialRampToValueAtTime(0.0001, at + 0.7)
      tone.connect(volume).connect(audio.destination)
      tone.start(at)
      tone.stop(at + 0.75)
      if (i === 1) tone.onended = () => void audio.close()
    })
  } catch {
    // No sound available; the switch still works.
  }
}
