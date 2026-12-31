import React, { useEffect, useState } from 'react'
import { PlusIcon } from 'lucide-react'

import { AppShell, Button, MascotCard, PageHeader, TabPanel, Tabs, type ScreenProps } from '../../shared/kit'

import { Board } from './components/Board'
import { EmptyBoards } from './components/EmptyBoards'
import { NewBoardModal } from './components/NewBoardModal'
import { TaskModal, type Draft } from './components/TaskModal'
import { BOARDS, moveTask, TODAY, type BoardData, type ColumnId, type Priority, type Task } from './components/data'

type Props = Partial<typeof args> & ScreenProps

export default function Tasks(props: Props) {
  const merged = { ...args, ...props }
  // Remounts when the state control flips, so the boards start again from it.
  return <TasksScreen key={merged.state} {...merged} />
}

function TasksScreen({ title, state, onNavigate, startNew }: typeof args & ScreenProps) {
  const [boards, setBoards] = useState<BoardData[]>(state === 'empty' ? [] : BOARDS)
  const [boardId, setBoardId] = useState(BOARDS[0].id)
  const [namingBoard, setNamingBoard] = useState(startNew ?? false)
  const [draft, setDraft] = useState<Draft | null>(null)

  const loadTasks = async () => {
    try {
      const res = await fetch('/api/brain')
      if (!res.ok) return
      const data = await res.json()
      const boardName = data?.taskBoard?.title || 'My Tasks'
      const rawTasks = Array.isArray(data?.tasks) ? data.tasks : []
      const dbTasks: Task[] = rawTasks.map(
        (t: { id: string; title: string; column_status: string; priority: string; due_date?: string | null }) => {
          const rawCol = (t.column_status || 'queue').toLowerCase()
          const col: ColumnId =
            rawCol === 'in_progress'
              ? 'progress'
              : rawCol === 'this_week'
                ? 'queue'
                : (['queue', 'today', 'progress', 'waiting', 'done'].includes(rawCol) ? rawCol : 'queue') as ColumnId
          const p = (t.priority || 'Medium').toLowerCase()
          const prio: Priority = p === 'high' ? 'High' : p === 'low' ? 'Low' : 'Medium'
          return {
            id: t.id,
            title: t.title,
            column: col,
            priority: prio,
            due: t.due_date ? String(t.due_date).slice(0, 10) : TODAY,
          }
        }
      )
      setBoards([{ id: 'main', name: boardName, tasks: dbTasks }])
      setBoardId('main')
    } catch (err) {
      console.warn('Failed to load tasks from backend:', err)
    }
  }

  useEffect(() => {
    void loadTasks()
    const onRefresh = () => void loadTasks()
    window.addEventListener('sera:refresh', onRefresh)
    return () => window.removeEventListener('sera:refresh', onRefresh)
  }, [])

  const board = boards.find((b) => b.id === boardId) ?? boards[0]
  const everyTask = boards.flatMap((b) => b.tasks)
  const today = everyTask.filter((t) => t.column === 'today').length
  const waiting = everyTask.filter((t) => t.column === 'waiting').length

  const addBoard = (name: string, tasks: BoardData['tasks'] = []) => {
    const id = `board-${Date.now()}`
    setBoards((was) => [...was, { id, name, tasks }])
    setBoardId(id)
    setNamingBoard(false)
  }
  const setTasks = (change: (tasks: BoardData['tasks']) => BoardData['tasks']) =>
    setBoards((was) => was.map((b) => (b.id === board?.id ? { ...b, tasks: change(b.tasks) } : b)))
  const newTask = (column: ColumnId) => setDraft({ title: '', note: '', column, priority: 'Medium', due: TODAY })

  const handleMove = async (id: string, column: ColumnId, beforeId?: string) => {
    setTasks((tasks) => moveTask(tasks, id, column, beforeId))
    try {
      await fetch('/api/brain', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'UPDATE_TASK_COLUMN',
          taskId: id,
          columnStatus: column.toUpperCase(),
        }),
      })
    } catch (err) {
      console.warn('Failed to update task column in DB:', err)
    }
  }

  const handleDelete = async (id: string) => {
    setTasks((tasks) => tasks.filter((t) => t.id !== id))
    setDraft(null)
    try {
      await fetch('/api/brain', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'DELETE_TASK', taskId: id }),
      })
    } catch (err) {
      console.warn('Failed to delete task in DB:', err)
    }
  }

  const handleSave = async ({ id, ...task }: { id?: string; title: string; note?: string; column: ColumnId; priority: Priority; due: string }) => {
    const tempId = id || `task-${Date.now()}`
    setTasks((tasks) => {
      if (!id) return [{ ...task, id: tempId }, ...tasks]
      const before = tasks.find((t) => t.id === id)
      const saved = tasks.map((t) => (t.id === id ? { ...task, id } : t))
      return before?.column === task.column ? saved : moveTask(saved, id, task.column)
    })
    setDraft(null)

    try {
      if (!id || id.startsWith('task-')) {
        const res = await fetch('/api/brain', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'CREATE_TASK',
            title: task.title,
            columnStatus: task.column.toUpperCase(),
            priority: task.priority.toUpperCase(),
            dueDate: task.due,
          }),
        })
        if (res.ok) await loadTasks()
      } else {
        await fetch('/api/brain', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'UPDATE_TASK_COLUMN',
            taskId: id,
            columnStatus: task.column.toUpperCase(),
          }),
        })
      }
    } catch (err) {
      console.warn('Failed to save task in DB:', err)
    }
  }

  return (
    <AppShell route="/tasks" onNavigate={onNavigate} width={board ? 'wide' : 'narrow'}>
      <PageHeader
        title={title}
        subtitle={board ? `${today} for today, ${waiting} waiting on someone else.` : undefined}
        action={
          <Button icon={PlusIcon} onClick={() => setNamingBoard(true)}>
            New board
          </Button>
        }
      />

      {board ? (
        <>
          <Tabs
            label="Board"
            options={boards.map((b) => ({ value: b.id, label: b.name }))}
            value={board.id}
            onChange={setBoardId}
            className="mb-5"
          />
          <TabPanel tab={board.id}>
            {board.tasks.length > 0 ? (
              <Board
                tasks={board.tasks}
                onMove={handleMove}
                onOpen={setDraft}
                onAdd={newTask}
              />
            ) : (
              <MascotCard
                title={`${board.name} is ready`}
                body="Add the first task and the columns will fill in around it."
                action={
                  <Button icon={PlusIcon} onClick={() => newTask('today')}>
                    New task
                  </Button>
                }
              />
            )}
          </TabPanel>
        </>
      ) : (
        <EmptyBoards onNew={() => setNamingBoard(true)} onPick={addBoard} />
      )}

      <NewBoardModal open={namingBoard} onClose={() => setNamingBoard(false)} onCreate={addBoard} />
      <TaskModal
        draft={draft}
        onClose={() => setDraft(null)}
        onDelete={handleDelete}
        onSave={handleSave}
      />
    </AppShell>
  )
}

export const args = {
  title: 'Tasks',
  state: 'boards',
}

export const argTypes = {
  title: { control: 'text' },
  state: { control: 'radio', options: ['boards', 'empty'] },
}
