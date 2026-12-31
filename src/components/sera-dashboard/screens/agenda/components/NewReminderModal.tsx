import React, { useId } from 'react'
import { format, parse } from 'date-fns'

import { Button, Modal, SelectField, TextField } from '../../../shared/kit'

import type { Person, Reminder } from './agenda'

type Props = { open: boolean; day: Date; onClose: () => void; onAdd: (reminder: Reminder) => void }

export function NewReminderModal({ open, day, onClose, onAdd }: Props) {
  const formId = useId()

  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const data = new FormData(e.currentTarget)
    const title = String(data.get('title')).trim()
    if (!title) return
    const critical = data.has('critical')
    onAdd({
      id: `reminder-${Date.now()}`,
      title,
      at: parse(`${data.get('date')} ${data.get('time')}`, 'yyyy-MM-dd HH:mm', new Date()),
      person: data.get('person') as Person,
      critical,
      chime: critical,
      done: false,
    })
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="New reminder"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form={formId}>
            Save reminder
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} className="space-y-4">
        <TextField
          label="What should I remember?"
          name="title"
          required
          pattern=".*\S.*"
          autoFocus
          autoComplete="off"
          placeholder="Call Hayleys about the invoice"
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Day" name="date" type="date" required defaultValue={format(day, 'yyyy-MM-dd')} />
          <TextField label="Time" name="time" type="time" required defaultValue="09:00" />
        </div>
        <SelectField label="Who is it for?" name="person" defaultValue="Chithila">
          <option value="Chithila">Me</option>
          <option value="Ammi">Ammi</option>
          <option value="Bandara">Bandara</option>
        </SelectField>
        <label className="flex cursor-pointer items-start gap-3">
          <input type="checkbox" name="critical" className="mt-0.5 size-5 shrink-0 accent-brand" />
          <span className="text-sm">
            <span className="block font-medium text-ink">Make it critical</span>
            <span className="block text-muted">Shows in amber and rings a chime.</span>
          </span>
        </label>
      </form>
    </Modal>
  )
}
