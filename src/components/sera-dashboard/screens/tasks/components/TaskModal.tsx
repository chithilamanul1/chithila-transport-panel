import React, { useRef, useState } from 'react'

import { Button, Modal, SelectField, TextField } from '../../../shared/kit'

import { COLUMNS, PRIORITIES, type ColumnId, type Priority, type Task } from './data'

/** A task being written; it has no id until it is first saved. */
export type Draft = Omit<Task, 'id'> & { id?: string }

type Props = {
  draft: Draft | null
  onClose: () => void
  onSave: (draft: Draft) => void
  onDelete: (id: string) => void
}

/** Adds a task, or opens one to edit it and move it without dragging. */
export function TaskModal({ draft, onClose, onSave, onDelete }: Props) {
  // Keeps the last task on show while the modal animates out.
  const last = useRef<Draft | null>(draft)
  if (draft) last.current = draft
  const shown = draft ?? last.current
  const id = shown?.id

  return (
    <Modal
      open={draft !== null}
      onClose={onClose}
      title={id ? 'Edit task' : 'New task'}
      footer={
        <>
          {id && (
            <Button variant="ghost" onClick={() => onDelete(id)} className="mr-auto text-danger hover:text-danger">
              Delete
            </Button>
          )}
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="task-form">
            {id ? 'Save' : 'Add task'}
          </Button>
        </>
      }
    >
      {shown && <TaskForm initial={shown} onSave={onSave} />}
    </Modal>
  )
}

function TaskForm({ initial, onSave }: { initial: Draft; onSave: (draft: Draft) => void }) {
  const [task, setTask] = useState(initial)
  const set = (change: Partial<Draft>) => setTask((was) => ({ ...was, ...change }))
  return (
    <form
      id="task-form"
      onSubmit={(e) => {
        e.preventDefault()
        const title = task.title.trim()
        if (title) onSave({ ...task, title, note: task.note?.trim() })
      }}
      className="grid gap-4 sm:grid-cols-2"
    >
      <TextField
        label="What needs doing"
        value={task.title}
        onChange={(e) => set({ title: e.target.value })}
        placeholder="Call Hayleys about the next load"
        required
        autoFocus={!initial.id}
        className="sm:col-span-2"
      />
      <TextField
        label="Note (optional)"
        value={task.note ?? ''}
        onChange={(e) => set({ note: e.target.value })}
        placeholder="Waiting on Bandara"
        className="sm:col-span-2"
      />
      <SelectField label="Column" value={task.column} onChange={(e) => set({ column: e.target.value as ColumnId })}>
        {COLUMNS.map((c) => (
          <option key={c.id} value={c.id}>
            {c.label}
          </option>
        ))}
      </SelectField>
      <SelectField
        label="Priority"
        value={task.priority}
        onChange={(e) => set({ priority: e.target.value as Priority })}
      >
        {PRIORITIES.map((p) => (
          <option key={p}>{p}</option>
        ))}
      </SelectField>
      <TextField label="Due date" type="date" value={task.due} onChange={(e) => set({ due: e.target.value })} />
    </form>
  )
}
