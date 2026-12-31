import { differenceInCalendarDays, format, parseISO } from 'date-fns'

export type ColumnId = 'queue' | 'today' | 'progress' | 'waiting' | 'done'
export type Priority = 'High' | 'Medium' | 'Low'

export type Task = {
  id: string
  title: string
  /** One short line of context, or who it is waiting on. */
  note?: string
  column: ColumnId
  priority: Priority
  /** ISO date, or empty for none. */
  due: string
}

export type BoardData = { id: string; name: string; tasks: Task[] }

export const COLUMNS: { id: ColumnId; label: string }[] = [
  { id: 'queue', label: 'Queue' },
  { id: 'today', label: 'Today' },
  { id: 'progress', label: 'In Progress' },
  { id: 'waiting', label: 'Waiting' },
  { id: 'done', label: 'Done' },
]

export const PRIORITIES: Priority[] = ['High', 'Medium', 'Low']

/** The dashboard is always seen on Thursday 31 December. */
export const TODAY = '2026-12-31'

export function dueLabel(due: string) {
  const days = differenceInCalendarDays(parseISO(due), parseISO(TODAY))
  if (days === 0) return 'Today'
  if (days === 1) return 'Tomorrow'
  return format(parseISO(due), 'EEE d MMM')
}

/** Puts a task in a column, ahead of `beforeId`, or last when there is none. */
export function moveTask(tasks: Task[], id: string, column: ColumnId, beforeId?: string) {
  const task = tasks.find((t) => t.id === id)
  if (!task || beforeId === id) return tasks
  const rest = tasks.filter((t) => t.id !== id)
  const at = beforeId ? rest.findIndex((t) => t.id === beforeId) : -1
  const index = at === -1 ? rest.length : at
  return [...rest.slice(0, index), { ...task, column }, ...rest.slice(index)]
}

export const BOARDS: BoardData[] = [
  {
    id: 'transport',
    name: 'Chithila Transport',
    tasks: [
      { id: 't1', title: 'Renew revenue licence for WP PP-8993', column: 'queue', priority: 'Medium', due: '2027-01-08' },
      { id: 't2', title: 'Get a quote for two rear tyres', column: 'queue', priority: 'Low', due: '2027-01-05' },
      { id: 't3', title: 'Submit Hayleys Invoice #24 - LKR\u00a045,000', column: 'today', priority: 'High', due: '2026-12-31' },
      { id: 't4', title: "Settle Bandara's batta for this week", column: 'today', priority: 'Medium', due: '2026-12-31' },
      { id: 't5', title: 'SLAF gate pass for Bandara', note: 'Katunayake, WP PP-8993', column: 'progress', priority: 'High', due: '2026-12-31' },
      { id: 't6', title: 'Payment for Invoice #23', note: 'Waiting on Hayleys', column: 'waiting', priority: 'High', due: '2026-12-29' },
      { id: 't7', title: 'Diesel receipts for December', note: 'Waiting on Bandara', column: 'waiting', priority: 'Low', due: '2027-01-02' },
      { id: 't8', title: 'Send signed POD to Hayleys', column: 'done', priority: 'Medium', due: '2026-12-30' },
      { id: 't9', title: 'Save the insurance copy', column: 'done', priority: 'Low', due: '2026-12-28' },
    ],
  },
  {
    id: 'seraa',
    name: 'Seraa AI',
    tasks: [
      { id: 's1', title: 'Write the January plan', column: 'queue', priority: 'Medium', due: '2027-01-04' },
      { id: 's2', title: "Check Ammi's Sinhala timetable reads well", column: 'today', priority: 'Medium', due: '2026-12-31' },
      { id: 's3', title: 'Tidy up the invoice template', column: 'progress', priority: 'Low', due: '2027-01-03' },
      { id: 's4', title: 'Connect the second WhatsApp number', column: 'done', priority: 'High', due: '2026-12-29' },
    ],
  },
  {
    id: 'home',
    name: 'Home with Ammi',
    tasks: [
      { id: 'h1', title: 'Service the washing machine', column: 'queue', priority: 'Low', due: '2027-01-09' },
      { id: 'h2', title: "Collect Ammi's prescription", column: 'today', priority: 'High', due: '2026-12-31' },
      { id: 'h3', title: 'Thread and lining for the sewing order', note: 'Waiting on Ammi', column: 'waiting', priority: 'Medium', due: '2027-01-02' },
      { id: 'h4', title: 'Pay the electricity bill', column: 'done', priority: 'Medium', due: '2026-12-28' },
    ],
  },
]
