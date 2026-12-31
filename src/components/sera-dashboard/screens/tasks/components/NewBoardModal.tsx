import React from 'react'

import { Button, Modal, TextField } from '../../../shared/kit'

type Props = { open: boolean; onClose: () => void; onCreate: (name: string) => void }

export function NewBoardModal({ open, onClose, onCreate }: Props) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="New board"
      subtitle="It starts with Queue, Today, In Progress, Waiting and Done."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="board-form">
            Create board
          </Button>
        </>
      }
    >
      <form
        id="board-form"
        onSubmit={(e) => {
          e.preventDefault()
          const name = String(new FormData(e.currentTarget).get('name') ?? '').trim()
          if (name) onCreate(name)
        }}
      >
        <TextField label="Board name" name="name" placeholder="Lorry repairs" maxLength={32} required autoFocus />
      </form>
    </Modal>
  )
}
