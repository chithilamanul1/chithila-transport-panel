import React from 'react'
import { BellIcon } from 'lucide-react'

import { AppShell, Button, MascotCard, PageHeader, type ScreenProps } from '../../shared/kit'

type Props = Partial<typeof args> & ScreenProps

export default function MasterSeraBot(props: Props) {
  const { heading, body, onNavigate } = { ...args, ...props }
  return (
    <AppShell route="/master" onNavigate={onNavigate}>
      <PageHeader title="Master Sera bot" />
      <MascotCard
        title={heading}
        body={body}
        action={
          <Button icon={BellIcon} onClick={() => onNavigate?.('/reminders', { startNew: true })}>
            Try it now
          </Button>
        }
      />
    </AppShell>
  )
}

export const args = {
  heading: 'Your first lesson: ask for a reminder',
  body: 'Give Sera bot a time and a name, and she will do the remembering for you.',
}

export const argTypes = {
  heading: { control: 'text' },
  body: { control: 'text' },
}
