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

/** Live current day in ISO format (YYYY-MM-DD). */
export const TODAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo' }).format(new Date())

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
    id: 'main',
    name: 'My Tasks',
    tasks: [],
  },
]
