import React from 'react'
import { CheckCheckIcon, SendIcon } from 'lucide-react'

import { Button, Modal } from '../../../shared/kit'

import type { Block } from './schedule'

type Props = {
  open: boolean
  plan: Block[]
  sent: boolean
  sending?: boolean
  onSend: () => void
  onClose: () => void
}

export function SendModal({ open, plan, sent, sending = false, onSend, onClose }: Props) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={sent ? 'Sent to Ammi' : 'Send to Ammi on WhatsApp'}
      subtitle="To 0774139621. Typed text only, no voice note."
      footer={
        sent ? (
          <Button onClick={onClose}>Done</Button>
        ) : (
          <>
            <Button variant="ghost" onClick={onClose} disabled={sending}>
              Cancel
            </Button>
            <Button variant="success" icon={SendIcon} onClick={onSend} disabled={sending}>
              {sending ? 'Sending to Ammi…' : 'Send message'}
            </Button>
          </>
        )
      }
    >
      <div className="rounded-2xl bg-emerald-50 p-3 sm:p-4">
        <div className="ml-auto w-full max-w-sm rounded-2xl rounded-tr-md bg-surface px-4 py-3 shadow-soft">
          <div lang="si" className="text-sm leading-[1.75] text-ink">
            <p className="font-semibold">අම්මාගේ දෛනික කාලසටහන</p>
            <p>සඳුදා සිට සිකුරාදා දක්වා</p>
            <ul className="mt-3 space-y-3">
              {plan.map((block) => (
                <li key={block.id}>
                  <span className="block text-[13px] font-semibold tabular-nums">
                    {block.start} – {block.end}
                  </span>
                  {block.emoji} {block.text}
                </li>
              ))}
            </ul>
          </div>
          <p role="status" className="mt-2 flex items-center justify-end gap-1 text-xs text-muted">
            {sent ? (
              <>
                Sent <CheckCheckIcon className="size-4 text-accent" />
              </>
            ) : (
              'Not sent yet'
            )}
          </p>
        </div>
      </div>
    </Modal>
  )
}
